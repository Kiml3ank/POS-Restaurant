/**
 * แปลงข้อความเปอร์เซ็นต์ ↔ basis point โดยไม่ผ่าน float
 *
 * ย้ายมาจาก `app/(admin)/admin/actions.ts` (2026-09-29) เพราะหน้าโปรโมชันต้องใช้ด้วย — ห้ามมีสำเนาที่สอง
 * ไม่มี `import "server-only"`: ฟอร์มฝั่ง client ใช้ `bpToPercentText()` เป็นค่าตั้งต้นได้
 */

/**
 * "7.5" (เปอร์เซ็นต์ที่คนกรอก) → 750 (basis point ที่ระบบเก็บ)
 *
 * แยกสตริงที่จุดทศนิยมแล้วประกอบเป็นจำนวนเต็มเอง **ห้ามคูณ 100 แบบ float**
 * ด้วยเหตุผลเดียวกับ `parseMoneyInput()` ใน lib/money.ts — `7.5 * 100` ให้
 * 750.0000000000001 ในบางค่า แล้วอัตราภาษีของร้านจะเพี้ยนแบบที่ไม่มีใครหาเจอ
 *
 * คืน NaN เมื่อรูปแบบผิด เพื่อให้ชั้น lib/server เป็นคนปฏิเสธที่เดียว
 * (ตรวจ Number.isInteger อยู่แล้ว) ไม่ใช่เงียบ ๆ กลายเป็น 0
 */
export function percentToBp(raw: FormDataEntryValue | null): number {
  const text = String(raw ?? "").trim();

  if (!/^\d+(\.\d{1,2})?$/.test(text)) {
    return Number.NaN;
  }

  const [whole, fraction = ""] = text.split(".");
  return Number.parseInt(whole, 10) * 100 + Number.parseInt(fraction.padEnd(2, "0") || "0", 10);
}

/** 2000 → "20" · 1250 → "12.5" · 5 → "0.05" — ค่าเริ่มต้นของช่องกรอก (ประกอบสตริงเอง ไม่หาร) */
export function bpToPercentText(bp: number): string {
  const digits = String(Math.max(0, Math.trunc(bp))).padStart(3, "0");
  const whole = digits.slice(0, -2);
  const fraction = digits.slice(-2).replace(/0+$/, "");

  return fraction ? `${whole}.${fraction}` : whole;
}
