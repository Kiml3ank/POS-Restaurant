/**
 * สร้างไอคอนแอป (PWA) จาก scripts/app-icon/counter-icon.svg — `npm run icons`
 *
 * ผลลัพธ์ (commit ไฟล์ที่ได้ไว้ ไม่ได้สร้างตอน build):
 *   - public/icons/icon-192.png · icon-512.png  → manifest (purpose "any" + "maskable")
 *   - app/apple-icon.png (180)                  → Next แปะ <link rel="apple-touch-icon"> ให้เอง (iPhone "Add to Home Screen")
 *   - app/icon.png (32)                         → favicon บนแท็บ
 *
 * ใช้ sharp ที่มากับ Next อยู่แล้ว (ไม่เพิ่ม dependency)
 */
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";

import sharp from "sharp";

const root = path.resolve(__dirname, "..", "..");
const svg = readFileSync(path.join(__dirname, "counter-icon.svg"));

const outputs: Array<[file: string, size: number]> = [
  ["public/icons/icon-192.png", 192],
  ["public/icons/icon-512.png", 512],
  ["app/apple-icon.png", 180],
  ["app/icon.png", 32],
];

async function main() {
  mkdirSync(path.join(root, "public/icons"), { recursive: true });

  for (const [file, size] of outputs) {
    // density สูงให้ SVG ถูก rasterize คมก่อนย่อ (ค่าตั้งต้น 72dpi ได้ขอบเบลอที่ 512)
    await sharp(svg, { density: 384 }).resize(size, size).png().toFile(path.join(root, file));
    console.log(`✓ ${file} (${size}×${size})`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
