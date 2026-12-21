import type { Currency } from "@/lib/generated/prisma/enums";
import { minorUnitsPerMajor } from "@/lib/money";

/**
 * ปุ่มลัด "ลูกค้ายื่นมาเท่าไร" ของช่องรับเงินสด (2026-12-21 · แทนสูตรเดิมใน payment-panel.tsx)
 *
 * สูตรเดิมปัดยอดขึ้นเป็นหลักพัน/ห้าพัน/หมื่น — ยอดกลมอยู่แล้วอย่าง 30.000 ₫ ปัดแล้วได้ 30.000 ทุกขั้น
 * เหลือปุ่มเดียว (รีวิว UI เจอ) · สูตรนี้ใช้ **ชุด 1-2-5 × 10ⁿ** ซึ่งธนบัตรเกือบทุกสกุลใช้ (₫ 10k/20k/50k · ฿ 20/50/100 · ₭ 1k/2k/5k)
 * จึงไม่ต้อง hardcode ธนบัตรของประเทศใด · เริ่มจากหน่วยที่ ≥ 1/10 ของยอด (ต่ำกว่านั้นได้ปุ่มที่ต่างจากยอดพอดีแค่เศษ)
 * แล้วปัดยอดขึ้นเป็นพหุคูณของหน่วยนั้น · จำนวนเต็มล้วน (ยกกำลังสิบด้วยการคูณวน ไม่ใช่ Math.pow)
 *
 * คืน: ยอดพอดี + ยอดกลมที่สูงกว่าอีกสูงสุด 4 ค่า เรียงจากน้อยไปมาก ไม่ซ้ำ
 */
const SERIES = [1, 2, 5];
const MAX_EXTRA = 4;

export function quickCashAmounts(grandTotal: number, currency: Currency): number[] {
  if (grandTotal <= 0) {
    return [];
  }

  const perMajor = minorUnitsPerMajor(currency);
  const result = [grandTotal];

  for (let power = 1; result.length <= MAX_EXTRA && power <= grandTotal * 100; power *= 10) {
    for (const digit of SERIES) {
      const unit = digit * power * perMajor;

      // หน่วยเล็กกว่า 1/10 ของยอด = ข้าม (unit * 10 < total เทียบด้วยจำนวนเต็ม ไม่หาร)
      if (unit * 10 < grandTotal) {
        continue;
      }

      const remainder = grandTotal % unit;
      const rounded = remainder === 0 ? grandTotal : grandTotal + (unit - remainder);

      if (rounded > result[result.length - 1] && result.length <= MAX_EXTRA) {
        result.push(rounded);
      }
    }
  }

  return result;
}
