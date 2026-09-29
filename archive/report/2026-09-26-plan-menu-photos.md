# อัปโหลดรูปเมนูจากหลังร้าน (spec + plan)

> **สถานะ:** ผู้ใช้สั่ง 2026-09-26 ("when customer scan QR code menu should have a picture" → ตอบ "1")
> สาขา `feat/ui-cleanup-2` (ต่อจากงานสไตล์ที่ยังไม่ commit)

## 1. ปัญหา

หน้าลูกค้า (`/t/...` · หน้าจาน · เมนูกำลังฮิต) **แสดงรูปได้อยู่แล้ว** ผ่าน `MenuItem.imageUrl` — แต่ไม่มีจานไหนมีรูป:
seed ไม่มีรูป และหลังร้านรับได้แค่ **ลิงก์** (`https://…` หรือ `/…`) ไม่มีทางอัปโหลดไฟล์จากเครื่อง

## 2. ทางที่เลือก

- **เก็บไฟล์ใน Postgres** ตารางใหม่ `MenuImage` (bytes + mimeType + byteSize + tenantId + คนอัป) — ไม่เก็บใน `public/`
  เพราะ Next เสิร์ฟ `public/` เฉพาะไฟล์ที่มีตอน build และ Vercel ไม่มีดิสก์ถาวร (deploy แผนบทที่ 16 = Vercel + managed Postgres)
- **ไม่แตะทางบันทึกเมนูเดิม:** ปุ่มอัปโหลดยิง `POST /api/menu-images` → ได้ `/api/menu-images/<id>` → เติมลงช่องลิงก์เดิมบนฟอร์ม →
  กดบันทึกผ่าน `upsertMenuItem()` เดิม (สิทธิ์เชน/ร้าน · AuditLog · `isUsableImageUrl` รับ `/…` อยู่แล้ว) → หน้าลูกค้าใช้ได้ทันที
- `GET /api/menu-images/<id>` **ไม่ต้องล็อกอิน** (ลูกค้าต้องเห็น · รูปเมนูไม่ใช่ความลับ · id เป็น cuid เดาไม่ได้) ·
  `Cache-Control: public, max-age=31536000, immutable` (อัปใหม่ = id ใหม่) · `X-Content-Type-Options: nosniff`

## 3. กฎความปลอดภัย

- อัปได้เฉพาะ `canEditMenu()` ผ่าน session จอ admin (`getCurrentStaff("admin")`) — route ตรวจเอง (ยิง POST ตรงได้)
- ชนิดไฟล์ตัดสินจาก **magic bytes ไม่ใช่นามสกุล/Content-Type ที่ client ส่ง** — JPEG (`FF D8 FF`) · PNG (`89 50 4E 47 0D 0A 1A 0A`) ·
  WebP (`RIFF....WEBP`) เท่านั้น · **ห้าม SVG** (สคริปต์ในไฟล์ = XSS บนโดเมนเรา)
- ขนาด ≤ 2 MB (`MENU_IMAGE_MAX_BYTES` ใน `lib/menu-image.ts` ไฟล์ไม่มี server-only ให้ฟอร์มเช็คก่อนส่งได้) · ไฟล์ว่าง = error
- คืน `errorKey` ไม่คืนประโยค: `error.image_too_large` · `error.image_type_invalid` · `error.image_missing` · `error.cannot_edit_item` (มีแล้ว)
- `tenantId` จากพนักงานเสมอ ไม่รับจากฟอร์ม

## 4. ไฟล์

| ไฟล์ | ทำ |
|---|---|
| `prisma/schema.prisma` + migration | `MenuImage` (`@@map("menu_images")`) · Tenant → Cascade · Staff (คนอัป) → SetNull |
| `lib/menu-image.ts` | `MENU_IMAGE_MAX_BYTES` · `detectImageType(bytes)` (ใช้ได้ทั้ง client/server) |
| `lib/server/menu-image.ts` | `saveMenuImage(staff, bytes)` · `getMenuImage(id)` |
| `app/api/menu-images/route.ts` | POST (multipart `file`) |
| `app/api/menu-images/[id]/route.ts` | GET |
| `app/(admin)/admin/_components/menu-forms.tsx` | ปุ่ม "Tải ảnh lên" ข้างช่องลิงก์ · เช็คขนาดก่อนส่ง · เติมลิงก์ + พรีวิวเดิม |
| `lib/i18n/{vi,en}.ts` | คีย์ปุ่ม/สถานะ/error |
| `scripts/smoke-menu-images.ts` + `package.json` | smoke ชุดที่ 24 |

## 5. ตรวจ

- smoke ใหม่ (RED ก่อน): สิทธิ์ (ครัว/พนักงานเสิร์ฟอัปไม่ได้) · JPEG/PNG/WebP ผ่าน · SVG/ข้อความ/ไฟล์ว่าง/เกิน 2MB ถูกปฏิเสธ ·
  bytes ที่อ่านกลับตรงกับที่อัป · tenantId มาจากพนักงาน · id ที่ไม่มี = null
- HTTP กับ build จริง: POST ไม่มี cookie = 401 · POST ด้วย cookie admin = 200 + url · GET = 200 + Content-Type ถูก + header cache/nosniff ·
  GET id มั่ว = 404 · หน้าลูกค้า `/t/a1x7qk` แสดงรูปจริง (ภาพหน้าจอ) · `next/image` optimize ผ่าน `/_next/image`
- tsc · eslint · build · smoke ทุกชุด · ดูภาพฟอร์มหลังร้าน

## 6. ไม่อยู่ในก้อนนี้

- รูปตัวอย่างใน seed (รอผู้ใช้ส่งรูปจริง — ทางเลือก a) · หน้าลูกค้าแบบการ์ดรูปใหญ่ (ขั้น B ของสไตล์ Organic)
- ลบไฟล์ที่อัปแล้วไม่ได้ใช้ (กำพร้า) — เล็ก ไม่กระทบ · บีบ/ย่อรูปฝั่ง server (`next/image` ย่อให้ตอนแสดงแล้ว)
