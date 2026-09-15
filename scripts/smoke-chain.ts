import "dotenv/config";

import { DOCUMENT_SERIES } from "@/lib/receipt";
import { prisma } from "@/lib/server/db";
import {
  SEED_SECOND_CODE,
  SEED_TENANT_SLUG,
  seedHqBranch,
} from "@/scripts/_shared/seed-branch";

/**
 * Smoke test ของเชน — เจ้าของเดียวหลายสาขา (spec 2026-09-14-plan-chain-design.md)
 *
 *     npm run smoke:chain
 *
 * ── สิ่งที่ชุดนี้ต้องพิสูจน์ ──────────────────────────────────────────────
 *   1. รหัสพนักงานไม่ซ้ำ **ทั้งเชน** แต่ซ้ำข้ามเชนได้
 *   2. เครื่องผูกกับสาขาเดียว และคนตั้งเครื่องต้องเป็นเจ้าของ/ผู้จัดการของสาขานั้น
 *   3. คนของสาขา A แตะสาขา B ไม่ได้ · เจ้าของเชนทำงานได้ทุกสาขา
 *
 * สร้างเชนชั่วคราวที่สอง (`smoke-chain-x`) เพื่อทดสอบการแยกเชน แล้วลบทิ้งใน finally
 */

const OTHER_SLUG = "smoke-chain-x";

let passed = 0;
let failed = 0;

function check(label: string, ok: boolean, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
  if (ok) {
    passed += 1;
  } else {
    failed += 1;
  }
}

/** ลบเชนชั่วคราวทั้งก้อน — Cascade จาก Tenant ลงไปถึงสาขา/พนักงาน/session */
async function dropOtherChain() {
  await prisma.tenant.deleteMany({ where: { slug: OTHER_SLUG } });
}

async function main() {
  await dropOtherChain();

  const hq = await seedHqBranch();
  const q7 = await prisma.branch.findFirstOrThrow({
    where: { code: SEED_SECOND_CODE, tenant: { slug: SEED_TENANT_SLUG } },
  });

  try {
    console.log("── 1. ข้อมูลเชน ─────────────────────────────────────────────────\n");

    check("HQ กับ Q7 อยู่เชนเดียวกัน", hq.tenantId === q7.tenantId);
    check("seedHqBranch() คืนสาขา HQ", hq.code === "HQ", hq.code);

    const counters = await prisma.documentCounter.findMany({ where: { branchId: q7.id } });
    check(
      "Q7 มีตัวเดินเลขเอกสารครบทุกชุด",
      DOCUMENT_SERIES.every((series) => counters.some((row) => row.series === series)),
      counters.map((row) => row.series).join(","),
    );

    const owner = await prisma.staff.findUniqueOrThrow({ where: { id: "seed-staff-owner" } });
    check("พนักงาน seed มี tenantId ตรงกับสาขา", owner.tenantId === hq.tenantId);

    let duplicateRejected = false;
    try {
      await prisma.staff.create({
        data: {
          tenantId: q7.tenantId,
          branchId: q7.id,
          code: "001",
          name: "ซ้ำในเชน",
          role: "SERVER",
          pinHash: "x",
        },
      });
    } catch (error) {
      duplicateRejected = (error as { code?: string }).code === "P2002";
    }
    check("รหัสพนักงานซ้ำกับสาขาอื่นในเชนเดียวกัน = ฐานปฏิเสธ", duplicateRejected);

    const other = await prisma.tenant.create({ data: { slug: OTHER_SLUG, name: "Smoke chain X" } });
    const otherBranch = await prisma.branch.create({
      data: { tenantId: other.id, code: "X1", name: "X1", currency: "VND", timezone: "Asia/Ho_Chi_Minh" },
    });
    const sameCodeOtherChain = await prisma.staff.create({
      data: {
        tenantId: other.id,
        branchId: otherBranch.id,
        code: "001",
        name: "รหัสเดียวกัน คนละเชน",
        role: "OWNER",
        pinHash: "x",
      },
    });
    check("รหัสพนักงานเดียวกันในเชนอื่น = ได้", sameCodeOtherChain.code === "001");
  } finally {
    await dropOtherChain();
  }

  console.log(`\nรวม ${passed + failed} เคส — PASS ${passed} · FAIL ${failed}`);
}

main()
  .catch((error) => {
    console.error(error);
    failed += 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
    process.exit(failed > 0 ? 1 : 0);
  });
