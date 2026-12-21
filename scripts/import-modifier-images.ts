import "dotenv/config";

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import sharp from "sharp";

import { prisma } from "@/lib/server/db";
import { saveMenuImage } from "@/lib/server/menu-image";
import type { CurrentStaff } from "@/lib/server/staff-session";

/**
 * นำเข้ารูปของตัวเลือก (ท็อปปิง/ระดับเผ็ด…) ทีละหลายรูป (dev tool · 2026-12-21) — แฝดของ `import-menu-photos.ts`
 *
 * ใช้: `npx tsx --conditions=react-server scripts/import-modifier-images.ts <โฟลเดอร์> [รหัสพนักงาน]`
 * ชื่อไฟล์ = `<Modifier.id>.svg|png|jpg|webp` · เรียกซ้ำกี่รอบก็ได้ (ทับรูปเดิม)
 * - ไอคอนต้นฉบับอยู่ `scripts/addon-icons/*.svg` · รูปถ่ายตัดพื้นหลังแล้วมาจาก `scripts/cutout-addons.py`
 * - ทุกไฟล์ถูกแปลงเป็น PNG ไม่เกิน 384px ก่อนเก็บ (SVG ไม่เก็บตรง ๆ — `saveMenuImage()` รับเฉพาะ jpeg/png/webp และ SVG ฝังสคริปต์ได้)
 * - bytes ผ่าน `saveMenuImage()` (ตรวจสิทธิ์/ขนาด/ชนิดที่เดียว) · ผูก URL + AuditLog `menu.modifier.update` ในทรานแซกชันเดียว
 * ⚠ ไม่มี request → ไม่ส่ง event realtime (จอที่เปิดอยู่เห็นรูปเมื่อโหลดใหม่)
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

  for (const file of readdirSync(dir).filter((name) => /\.(svg|jpe?g|png|webp)$/i.test(name))) {
    const modifierId = file.replace(/\.[^.]+$/, "");
    const modifier = await prisma.modifier.findFirst({
      where: { id: modifierId, tenantId: staff.tenantId },
      select: { id: true, name: true, imageUrl: true, branchId: true },
    });

    if (!modifier) {
      console.log(`SKIP  ${file} — ไม่มีตัวเลือกนี้ในเชน`);
      continue;
    }

    const png = await sharp(readFileSync(join(dir, file)), { density: 300 })
      .resize(384, 384, { fit: "inside", withoutEnlargement: false })
      .png()
      .toBuffer();
    const saved = await saveMenuImage(actor, new Uint8Array(png));

    if (!saved.ok) {
      console.log(`FAIL  ${modifier.name} — ${saved.errorKey}`);
      continue;
    }

    await prisma.$transaction([
      prisma.modifier.update({ where: { id: modifier.id }, data: { imageUrl: saved.data.url } }),
      prisma.auditLog.create({
        data: {
          branchId: staff.branchId,
          staffId: staff.id,
          action: "menu.modifier.update",
          entityType: "modifier",
          entityId: modifier.id,
          metadata: {
            scope: modifier.branchId ? "branch" : "chain",
            source: "import-modifier-images",
            before: { imageUrl: modifier.imageUrl },
            after: { imageUrl: saved.data.url },
          },
        },
      }),
    ]);

    done++;
    console.log(`OK    ${modifier.name}`);
  }

  console.log(`\nนำเข้า ${done} รูป`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
