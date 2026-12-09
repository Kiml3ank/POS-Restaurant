/**
 * สร้างไอคอนแอป (PWA) จากโลโก้ร้าน LAORUM (scripts/app-icon/laorum-mark.png) — `npm run icons`
 *
 * laorum-mark.png = ส่วนบนของโลโก้ (หลังคา + ລາວລໍາ) สร้างโดย `scripts/app-icon/brand-logo.ts` จากภาพที่ผู้ใช้ส่งมา (2026-12-09)
 * · แทนไอคอนเคาน์เตอร์ + กระดิ่งเดิม (2026-11-10)
 *
 * ผลลัพธ์ (commit ไฟล์ที่ได้ไว้ ไม่ได้สร้างตอน build):
 *   - public/icons/icon-192.png · icon-512.png  → manifest (purpose "any" + "maskable")
 *   - app/apple-icon.png (180)                  → Next แปะ <link rel="apple-touch-icon"> ให้เอง (iPhone "Add to Home Screen")
 *   - app/icon.png (32)                         → favicon บนแท็บ
 *
 * พื้นเต็มกรอบสีครีม (--color-bg) ไม่มีมุมมน/ขอบโปร่ง เพราะ Android/iOS ตัดมุมเอง และไอคอน maskable ต้องไม่มีขอบโปร่ง ·
 * โลโก้กว้าง 72% ของกรอบ = อยู่ใน safe zone วงกลมรัศมี 40% ของ maskable
 * ใช้ sharp ที่มากับ Next อยู่แล้ว (ไม่เพิ่ม dependency)
 */
import { mkdirSync } from "node:fs";
import path from "node:path";

import sharp from "sharp";

const root = path.resolve(__dirname, "..", "..");
const mark = path.join(__dirname, "laorum-mark.png");
const BACKGROUND = "#FAFAF9";

const outputs: Array<[file: string, size: number, markWidth: number]> = [
  ["public/icons/icon-192.png", 192, 0.72],
  ["public/icons/icon-512.png", 512, 0.72],
  ["app/apple-icon.png", 180, 0.78],
  // favicon เล็กมาก ให้โลโก้เต็มกรอบที่สุดเท่าที่ทำได้
  ["app/icon.png", 32, 0.94],
];

async function main() {
  mkdirSync(path.join(root, "public/icons"), { recursive: true });

  for (const [file, size, ratio] of outputs) {
    const logo = await sharp(mark).resize({ width: Math.round(size * ratio) }).png().toBuffer();
    await sharp({ create: { width: size, height: size, channels: 4, background: BACKGROUND } })
      .composite([{ input: logo, gravity: "center" }])
      .flatten({ background: BACKGROUND })
      .png()
      .toFile(path.join(root, file));
    console.log(`✓ ${file} (${size}×${size})`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
