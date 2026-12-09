/**
 * โลโก้ร้าน "LAORUM POS" (ผู้ใช้ส่งมา 2026-12-09) → ไฟล์ที่แอปใช้ — `npx tsx scripts/app-icon/brand-logo.ts <ภาพต้นฉบับ>`
 *
 * ภาพต้นฉบับเป็นหมึกเข้มบนพื้นครีม → ทำพื้นให้โปร่ง (alpha = ความเข้มของหมึก) จะได้วางบนพื้นจอสีไหนก็ได้
 * ผลลัพธ์ (commit ไฟล์ที่ได้ไว้):
 *   - public/brand/laorum-logo.png        → โลโก้เต็ม (หน้าล็อกอิน · หน้าแรก)
 *   - scripts/app-icon/laorum-mark.png    → ส่วนบน (หลังคา + ລາວລໍາ) ใช้ทำไอคอนแอปใน generate.ts
 */
import { mkdirSync } from "node:fs";
import path from "node:path";

import sharp from "sharp";

const root = path.resolve(__dirname, "..", "..");
const INK = { r: 43, g: 43, b: 43 }; // --color-foreground #2B2B2B

async function inkOnTransparent(input: sharp.Sharp) {
  const { data, info } = await input.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 4) {
    const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    // พื้นครีม (~245) → 0 · หมึก (~40) → 255 · ขอบกลางทางคงความนุ่ม
    const a = Math.max(0, Math.min(255, Math.round(((235 - lum) / (235 - 60)) * 255)));
    data[i] = INK.r;
    data[i + 1] = INK.g;
    data[i + 2] = INK.b;
    data[i + 3] = a;
  }
  return sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } });
}

async function main() {
  const source = process.argv[2];
  if (!source) throw new Error("ต้องระบุไฟล์ภาพต้นฉบับ");
  mkdirSync(path.join(root, "public/brand"), { recursive: true });

  const full = await inkOnTransparent(sharp(source));
  const fullPng = await full.png().toBuffer();
  await sharp(fullPng).trim().resize({ width: 1200, withoutEnlargement: true }).png({ compressionLevel: 9 })
    .toFile(path.join(root, "public/brand/laorum-logo.png"));

  // ส่วนบนของภาพ (หลังคา + ตัวอักษรลาว) — ตัดเหนือเส้น "LAORUM"
  const meta = await sharp(source).metadata();
  const top = await inkOnTransparent(
    sharp(source).extract({ left: 0, top: 0, width: meta.width!, height: Math.round(meta.height! * 0.62) }),
  );
  await sharp(await top.png().toBuffer()).trim().png().toFile(path.join(root, "scripts/app-icon/laorum-mark.png"));
  console.log("✓ public/brand/laorum-logo.png · scripts/app-icon/laorum-mark.png");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
