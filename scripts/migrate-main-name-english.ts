import "dotenv/config";

import { Prisma } from "@/lib/generated/prisma/client";
import { applyTranslationPatch, readMenuTranslation } from "@/lib/menu-i18n";
import { prisma } from "@/lib/server/db";
import { SEED_TENANT_SLUG } from "@/scripts/_shared/seed-branch";

/**
 * สลับชื่อหลักจากเวียดนามเป็นอังกฤษ (dev tool ครั้งเดียว · ผู้ใช้ตัดสิน 2026-12-22)
 *
 * ใช้: `npx tsx --conditions=react-server scripts/migrate-main-name-english.ts`
 * ทุกแถวที่มีคำแปล `en`: ชื่อ/คำอธิบายอังกฤษขึ้นเป็นชื่อหลัก · ของเดิมลงไปเป็นคำแปล `vi` · ลาว/ไทย/จีน/เกาหลีไม่แตะ
 * · รันซ้ำได้ (สลับแล้วไม่มี `en` เหลือ) · **ไม่แตะบิล/ใบเสร็จเก่า** — พวกนั้นเก็บ snapshot ชื่อ ณ วันขาย
 */
type Row = { name: string; description?: string | null; translations: unknown };

/** ตารางที่ไม่มีคอลัมน์คำแปล — แทนเฉพาะชื่อที่ยังเป็นค่าจาก seed เป๊ะ ๆ */
const PLAIN_NAMES: Record<string, string> = {
  "Bếp nóng": "Hot kitchen",
  "Quầy pha chế": "Drinks bar",
  "Bếp bánh": "Dessert station",
  "Quầy mang đi": "Takeaway counter",
};
const OLD_FOOTER = "Cảm ơn quý khách — hẹn gặp lại!";

function swapped(row: Row) {
  const name = readMenuTranslation(row.translations, "en", "name");

  if (!name) {
    return null;
  }

  const description = readMenuTranslation(row.translations, "en", "description");
  const translations =
    applyTranslationPatch(row.translations, { vi: { name: row.name, description: row.description } }) ?? Prisma.DbNull;

  return { text: { name, translations }, description: description ?? row.description };
}

async function main() {
  const { id: tenantId } = await prisma.tenant.findUniqueOrThrow({ where: { slug: SEED_TENANT_SLUG } });

  const count = await prisma.$transaction(async (tx) => {
    const done = { categories: 0, groups: 0, modifiers: 0, items: 0, promotions: 0, branches: 0, plain: 0 };

    for (const row of await tx.menuCategory.findMany({ where: { tenantId } })) {
      const next = swapped(row);
      if (next) { await tx.menuCategory.update({ where: { id: row.id }, data: next.text }); done.categories += 1; }
    }
    for (const row of await tx.modifierGroup.findMany({ where: { tenantId } })) {
      const next = swapped(row);
      if (next) { await tx.modifierGroup.update({ where: { id: row.id }, data: next.text }); done.groups += 1; }
    }
    for (const row of await tx.modifier.findMany({ where: { tenantId } })) {
      const next = swapped(row);
      if (next) { await tx.modifier.update({ where: { id: row.id }, data: next.text }); done.modifiers += 1; }
    }
    for (const row of await tx.menuItem.findMany({ where: { tenantId } })) {
      const next = swapped(row);
      if (next) {
        await tx.menuItem.update({ where: { id: row.id }, data: { ...next.text, description: next.description } });
        done.items += 1;
      }
    }
    for (const row of await tx.promotion.findMany({ where: { tenantId } })) {
      const next = swapped(row);
      if (next) { await tx.promotion.update({ where: { id: row.id }, data: next.text }); done.promotions += 1; }
    }
    for (const row of await tx.branch.findMany({ where: { tenantId } })) {
      const next = swapped(row);
      if (next) { await tx.branch.update({ where: { id: row.id }, data: next.text }); done.branches += 1; }
    }

    const branch = { tenantId };
    await tx.branch.updateMany({ where: { tenantId, receiptFooter: OLD_FOOTER }, data: { receiptFooter: "Thank you — see you again!" } });
    for (const [from, to] of Object.entries(PLAIN_NAMES)) {
      const stations = await tx.station.updateMany({ where: { name: from, branch }, data: { name: to } });
      const points = await tx.salePoint.updateMany({ where: { name: from, branch }, data: { name: to } });
      done.plain += stations.count + points.count;
    }

    return done;
  }, { timeout: 60_000 });

  console.log(JSON.stringify(count));
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
