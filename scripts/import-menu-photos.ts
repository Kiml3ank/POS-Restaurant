import "dotenv/config";

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { prisma } from "@/lib/server/db";
import { saveMenuImage } from "@/lib/server/menu-image";
import type { CurrentStaff } from "@/lib/server/staff-session";

/**
 * นำเข้ารูปเมนูทีละหลายรูป (dev tool · 2026-11-08) — แทนการกดอัปโหลดทีละเมนูในหลังร้าน
 *
 * ใช้: `npx tsx --conditions=react-server scripts/import-menu-photos.ts <โฟลเดอร์รูป> [รหัสพนักงาน]`
 * ชื่อไฟล์ = `<MenuItem.id>.jpg|png|webp` · พนักงานตั้งต้น `001` (เจ้าของเชน seed)
 *
 * เดินทางเดียวกับหลังร้าน: bytes ผ่าน `saveMenuImage()` (ตรวจสิทธิ์/ขนาด/ชนิดไฟล์ที่เดียว) แล้วผูก URL กับเมนู
 * + AuditLog `menu.menuItem.update` ในทรานแซกชันเดียว · ไม่แตะชื่อ/ราคา
 * ⚠ สคริปต์ไม่มี request → ไม่ส่ง event realtime (จอที่เปิดอยู่เห็นรูปเมื่อโหลดใหม่)
 */
async function main() {
  const dir = process.argv[2];
  const staffCode = process.argv[3] ?? "001";

  if (!dir) {
    throw new Error("ต้องระบุโฟลเดอร์รูป");
  }

  const staff = await prisma.staff.findFirst({
    where: { code: staffCode, isActive: true, tenant: { slug: "sen-vang" } },
    select: { id: true, tenantId: true, branchId: true, role: true, name: true },
  });

  if (!staff) {
    throw new Error(`ไม่พบพนักงาน ${staffCode}`);
  }

  // saveMenuImage ใช้แค่ id · tenantId · role
  const actor = staff as unknown as CurrentStaff;
  let done = 0;

  for (const file of readdirSync(dir).filter((name) => /\.(jpe?g|png|webp)$/i.test(name))) {
    const itemId = file.replace(/\.[^.]+$/, "");
    const item = await prisma.menuItem.findFirst({
      where: { id: itemId, tenantId: staff.tenantId },
      select: { id: true, name: true, imageUrl: true, branchId: true },
    });

    if (!item) {
      console.log(`SKIP  ${file} — ไม่มีเมนูนี้ในเชน`);
      continue;
    }

    const saved = await saveMenuImage(actor, new Uint8Array(readFileSync(join(dir, file))));

    if (!saved.ok) {
      console.log(`FAIL  ${item.name} — ${saved.errorKey}`);
      continue;
    }

    await prisma.$transaction([
      prisma.menuItem.update({ where: { id: item.id }, data: { imageUrl: saved.data.url } }),
      prisma.auditLog.create({
        data: {
          branchId: staff.branchId,
          staffId: staff.id,
          action: "menu.menuItem.update",
          entityType: "menuItem",
          entityId: item.id,
          metadata: {
            scope: item.branchId ? "branch" : "chain",
            source: "import-menu-photos",
            before: { imageUrl: item.imageUrl },
            after: { imageUrl: saved.data.url },
          },
        },
      }),
    ]);

    done++;
    console.log(`OK    ${item.name}`);
  }

  console.log(`\nนำเข้า ${done} รูป`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
