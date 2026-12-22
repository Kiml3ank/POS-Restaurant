import "dotenv/config";

import { prisma } from "@/lib/server/db";
import { writeLaoMenu } from "@/prisma/seed-lao-menu";
import { SEED_TENANT_SLUG } from "@/scripts/_shared/seed-branch";

/**
 * เพิ่มหมวดอาหารลาวลงฐานที่มีข้อมูลอยู่แล้ว (dev tool · 2026-12-22) — ข้อมูลอยู่ที่ `prisma/seed-lao-menu.ts`
 *
 * ใช้: `npx tsx --conditions=react-server scripts/import-laorum-menu.ts`
 * ทั้งชุดอยู่ในทรานแซกชันเดียว · ไม่แตะเมนูเวียดนาม · จอที่เปิดอยู่เห็นเมนูใหม่เมื่อโหลดใหม่ (ไม่มี event realtime)
 */
async function main() {
  const tenant = await prisma.tenant.findUniqueOrThrow({ where: { slug: SEED_TENANT_SLUG } });

  if (tenant.menuCurrency !== "LAK") {
    throw new Error(`ราคาในชุดนี้เป็นกีบ แต่เมนูเชนเป็น ${tenant.menuCurrency}`);
  }

  const result = await prisma.$transaction((tx) => writeLaoMenu(tx, tenant.id), { timeout: 60_000 });
  console.log(`หมวด ${result.categories} · กลุ่มตัวเลือก ${result.groups} · จาน ${result.items}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
