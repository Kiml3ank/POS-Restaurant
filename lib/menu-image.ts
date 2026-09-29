/**
 * กติกาของรูปเมนูที่อัปโหลด — ไฟล์นี้ **ไม่มี `server-only`** โดยตั้งใจ
 * ฟอร์มหลังร้านใช้เช็คขนาด/ชนิดก่อนส่ง (ไม่ต้องรออัปทั้งไฟล์แล้วค่อยรู้ว่าไม่ผ่าน)
 * และ server ใช้ตัวเดียวกันตัดสินจริงใน `lib/server/menu-image.ts` — กติกาจึงไม่แยกเป็นสองชุด
 */

/** 2 MB — รูปจากมือถือที่ย่อแล้วพอ · `next/image` ย่อให้อีกทีตอนแสดง */
export const MENU_IMAGE_MAX_BYTES = 2 * 1024 * 1024;

export type MenuImageMime = "image/jpeg" | "image/png" | "image/webp";

/**
 * ชนิดไฟล์จาก **magic bytes** — ไม่เชื่อนามสกุลหรือ Content-Type ที่ client ส่งมา (ปลอมได้)
 *
 * รับแค่สามชนิดที่ `next/image` แสดงได้และไม่มีสคริปต์ข้างใน · **ไม่รับ SVG** (เป็น XML ที่ฝัง `<script>` ได้
 * เปิดตรงจาก `/api/menu-images/<id>` = สคริปต์รันบนโดเมนเรา) · ไม่รับ GIF/HEIC (HEIC เบราว์เซอร์ส่วนใหญ่แสดงไม่ได้)
 */
export function detectImageType(bytes: Uint8Array): MenuImageMime | null {
  const startsWith = (sig: number[], offset = 0) =>
    bytes.length >= offset + sig.length && sig.every((b, i) => bytes[offset + i] === b);

  if (startsWith([0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  // "RIFF" <ขนาด 4 ไบต์> "WEBP" — RIFF อย่างเดียวไม่พอ (WAV/AVI ก็ขึ้นต้นแบบนี้)
  if (startsWith([0x52, 0x49, 0x46, 0x46]) && startsWith([0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";

  return null;
}

/** URL ที่ใส่ลง `MenuItem.imageUrl` — ทั้ง route และ server ใช้ตัวนี้ ไม่ประกอบสตริงเอง */
export function menuImageUrl(id: string) {
  return `/api/menu-images/${id}`;
}
