import "dotenv/config";

import { applyRate } from "@/lib/bill";
import { branchClock, minuteFromTime, timeFromMinute, weekdayBit } from "@/lib/branch-clock";
import { branchDayKey } from "@/lib/branch-day";
import { lineTotalOf } from "@/lib/money";
import { bpToPercentText, percentToBp } from "@/lib/percent";
import { isPromotionLive, pickPromotion, promotionStatus, promotionUnitDiscount, type PromotionRule } from "@/lib/promotion";
import { prisma } from "@/lib/server/db";
import { stopRealtime } from "@/lib/server/realtime";

/**
 * Smoke test ของโปรโมชันอัตโนมัติ (spec 2026-09-29-plan-promotions-design.md §9)
 * เชนทดสอบของตัวเอง `smk-promo` (ไม่แตะเชน sen-vang) · ล้างทิ้งทั้งก่อนและหลัง
 */

let passed = 0;
let failed = 0;

function check(label: string, ok: boolean, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
  if (ok) {
    passed += 1;
  } else {
    failed += 1;
    process.exitCode = 1;
  }
}

/** เวลา ISO ตาม offset ที่ระบุ — มีเคสพิสูจน์ในหัวข้อ A ก่อนใช้ (กฎ scripts/CLAUDE.md) */
function at(day: string, hhmm: string, offset: string): Date {
  return new Date(`${day}T${hhmm}:00${offset}`);
}

function rule(over: Partial<PromotionRule> = {}): PromotionRule {
  return {
    id: "r1",
    kind: "PERCENT",
    value: 2_000,
    startDay: "2026-01-01",
    endDay: null,
    weekdays: 127,
    startMinute: 14 * 60,
    endMinute: 17 * 60,
    isActive: true,
    createdAt: new Date("2026-01-01T00:00:00Z"),
    ...over,
  };
}

function sectionA() {
  console.log("\n── A. นาฬิกาของร้านและช่วงเวลา ──────────────────────────────────\n");
  const HCM = "Asia/Ho_Chi_Minh";
  const TYO = "Asia/Tokyo";
  // 2026-01-15 เป็นวันพฤหัสบดี
  const c1659 = branchClock(HCM, at("2026-01-15", "16:59", "+07:00"));
  check("เวลาที่สร้าง: 16:59 +07 = 09:59Z", at("2026-01-15", "16:59", "+07:00").toISOString() === "2026-01-15T09:59:00.000Z");
  check(
    "branchClock.dayKey ตรงกับ branchDayKey",
    c1659.dayKey.replaceAll("-", "") === branchDayKey(HCM, at("2026-01-15", "16:59", "+07:00")),
  );
  check("branchClock.minute 16:59 = 1019", c1659.minute === 1019);
  check("branchClock วันพฤหัส = bit ของ thu", c1659.weekdayBit === weekdayBit("thu"));
  const tokyoLate = branchClock(TYO, at("2026-01-15", "23:30", "+07:00"));
  check("instant เดียวกันที่โตเกียวเป็นวันถัดไป 01:30", tokyoLate.dayKey === "2026-01-16" && tokyoLate.minute === 90);
  check("เที่ยงคืนพอดี = นาที 0 (ไม่ใช่ 24:00)", branchClock(HCM, at("2026-01-16", "00:00", "+07:00")).minute === 0);
  check("16:59 อยู่ในช่วง 14–17", isPromotionLive(rule(), c1659));
  check("17:00 ไม่อยู่ (endMinute ไม่รวม)", !isPromotionLive(rule(), branchClock(HCM, at("2026-01-15", "17:00", "+07:00"))));
  check("13:59 ไม่อยู่", !isPromotionLive(rule(), branchClock(HCM, at("2026-01-15", "13:59", "+07:00"))));
  check("14:00 อยู่", isPromotionLive(rule(), branchClock(HCM, at("2026-01-15", "14:00", "+07:00"))));
  check(
    "ไม่มีเวลา = ทั้งวัน",
    isPromotionLive(rule({ startMinute: null, endMinute: null }), branchClock(HCM, at("2026-01-15", "03:00", "+07:00"))),
  );
  check("วันที่ไม่ได้เลือก (เฉพาะจันทร์) ไม่อยู่", !isPromotionLive(rule({ weekdays: weekdayBit("mon") }), c1659));
  check("ก่อน startDay ไม่อยู่", !isPromotionLive(rule({ startDay: "2026-01-16" }), c1659));
  check("endDay รวมวันสุดท้าย", isPromotionLive(rule({ endDay: "2026-01-15" }), c1659));
  check("หลัง endDay ไม่อยู่", !isPromotionLive(rule({ endDay: "2026-01-14" }), c1659));
  check("isActive=false ไม่อยู่", !isPromotionLive(rule({ isActive: false }), c1659));
  check("สถานะ live", promotionStatus(rule(), c1659) === "live");
  check(
    "สถานะ upcoming (นอกเวลาแต่ยังไม่หมดอายุ)",
    promotionStatus(rule(), branchClock(HCM, at("2026-01-15", "18:00", "+07:00"))) === "upcoming",
  );
  check("สถานะ ended", promotionStatus(rule({ endDay: "2026-01-14" }), c1659) === "ended");
  check("สถานะ off มาก่อนทุกอย่าง", promotionStatus(rule({ isActive: false, endDay: "2026-01-14" }), c1659) === "off");
  check("minuteFromTime('14:30') = 870", minuteFromTime("14:30") === 870);
  check("minuteFromTime('') = null", minuteFromTime("") === null);
  check("minuteFromTime('25:00') = NaN", Number.isNaN(minuteFromTime("25:00")));
  check("timeFromMinute(870) = '14:30'", timeFromMinute(870) === "14:30");
  check("ส่วนลด % ปัดครึ่งขึ้น", promotionUnitDiscount({ kind: "PERCENT", value: 2_000 }, 29_000) === 5_800);
  check("ส่วนลดจำนวนเงินไม่เกินราคา", promotionUnitDiscount({ kind: "AMOUNT", value: 9_000 }, 5_000) === 5_000);
  const best = pickPromotion(
    [rule({ id: "a", value: 1_000 }), rule({ id: "b", kind: "AMOUNT", value: 7_000 }), rule({ id: "c", value: 2_000 })],
    29_000,
  );
  check("หลายโปร = ลดมากสุด (AMOUNT 7.000 > 20% = 5.800)", best?.promotion.id === "b" && best.unitDiscount === 7_000);
  const tie = pickPromotion(
    [
      rule({ id: "late", value: 2_000, createdAt: new Date("2026-02-01T00:00:00Z") }),
      rule({ id: "early", value: 2_000, createdAt: new Date("2026-01-01T00:00:00Z") }),
    ],
    29_000,
  );
  check("ลดเท่ากัน = สร้างก่อน", tie?.promotion.id === "early");
  check("ราคา 0 = ไม่มีโปร", pickPromotion([rule()], 0) === null);
}

async function main() {
  console.log("\n── 0. สูตรพื้นฐาน ────────────────────────────────────────────────\n");
  check("lineTotalOf หักส่วนลดต่อชิ้นก่อนคูณจำนวน", lineTotalOf(29_000, 10_000, 2, 5_800) === 66_400);
  check("lineTotalOf ส่วนลด 0 = สูตรเดิม", lineTotalOf(29_000, 10_000, 2, 0) === 78_000);
  check("applyRate ปัดครึ่งขึ้น (29.000 × 20%)", applyRate(29_000, 2_000) === 5_800);
  check("applyRate ปัดครึ่งขึ้น (25 × 10%)", applyRate(25, 1_000) === 3);
  check("percentToBp('20') = 2000", percentToBp("20") === 2_000);
  check("percentToBp('12.5') = 1250", percentToBp("12.5") === 1_250);
  check("percentToBp('abc') = NaN", Number.isNaN(percentToBp("abc")));
  check("bpToPercentText(2000) = '20'", bpToPercentText(2_000) === "20");
  check("bpToPercentText(1250) = '12.5'", bpToPercentText(1_250) === "12.5");
  check("bpToPercentText(5) = '0.05'", bpToPercentText(5) === "0.05");
  check(
    "OrderItem มีคอลัมน์ unitDiscount (default 0)",
    (
      await prisma.$queryRaw<Array<{ n: bigint }>>`
        SELECT count(*) AS n FROM information_schema.columns
        WHERE table_name = 'order_items' AND column_name = 'unitDiscount'`
    )[0].n === BigInt(1),
  );

  sectionA();
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    console.log(`\nรวม ${passed + failed} เคส — PASS ${passed} · FAIL ${failed}`);
    await stopRealtime();
    await prisma.$disconnect();
  });
