import "dotenv/config";

import { applyRate } from "@/lib/bill";
import { lineTotalOf } from "@/lib/money";
import { bpToPercentText, percentToBp } from "@/lib/percent";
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
