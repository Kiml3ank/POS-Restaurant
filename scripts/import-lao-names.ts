import "dotenv/config";

import { Prisma } from "@/lib/generated/prisma/client";
import { applyTranslationPatch, readMenuTranslation } from "@/lib/menu-i18n";
import { prisma } from "@/lib/server/db";
import {
  LAO_BRANCH_NAMES,
  LAO_CATEGORY_NAMES,
  LAO_GROUP_NAMES,
  LAO_MODIFIER_NAMES,
} from "@/prisma/seed-lao-names";
import { SEED_TENANT_SLUG } from "@/scripts/_shared/seed-branch";

/**
 * เติมชื่อลาวของหมวด/ตัวเลือก/สาขาลงฐานที่มีข้อมูลอยู่แล้ว (dev tool · 2026-12-22)
 *
 * ใช้: `npx tsx --conditions=react-server scripts/import-lao-names.ts`
 * เติม **เฉพาะแถวที่ยังไม่มีชื่อลาว** — ชื่อที่แก้เองในหลังร้านไม่ถูกทับ · รันซ้ำได้
 */
type Row = { id: string; translations: unknown };

function patchOf(row: Row, lao: string | undefined) {
  if (!lao || readMenuTranslation(row.translations, "lo", "name")) {
    return null;
  }

  return { translations: applyTranslationPatch(row.translations, { lo: { name: lao } }) ?? Prisma.DbNull };
}

async function main() {
  const { id: tenantId } = await prisma.tenant.findUniqueOrThrow({ where: { slug: SEED_TENANT_SLUG } });

  const filled = await prisma.$transaction(async (tx) => {
    let count = 0;

    for (const row of await tx.menuCategory.findMany({ where: { tenantId } })) {
      const data = patchOf(row, LAO_CATEGORY_NAMES[row.id]);
      if (data) { await tx.menuCategory.update({ where: { id: row.id }, data }); count += 1; }
    }
    for (const row of await tx.modifierGroup.findMany({ where: { tenantId } })) {
      const data = patchOf(row, LAO_GROUP_NAMES[row.id]);
      if (data) { await tx.modifierGroup.update({ where: { id: row.id }, data }); count += 1; }
    }
    for (const row of await tx.modifier.findMany({ where: { tenantId } })) {
      const data = patchOf(row, LAO_MODIFIER_NAMES[row.id]);
      if (data) { await tx.modifier.update({ where: { id: row.id }, data }); count += 1; }
    }
    for (const row of await tx.branch.findMany({ where: { tenantId } })) {
      const data = patchOf(row, LAO_BRANCH_NAMES[row.code]);
      if (data) { await tx.branch.update({ where: { id: row.id }, data }); count += 1; }
    }

    return count;
  }, { timeout: 30_000 });

  console.log(`เติมชื่อลาว ${filled} แถว`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
