# อัปโหลดรูปเมนูจากหลังร้าน (2026-09-26)

> **สถานะ:** เสร็จ ตรวจครบ · สาขา `feat/ui-cleanup-2` · **ยังไม่ commit** · spec+plan `2026-09-26-plan-menu-photos.md`
> ที่มา: ผู้ใช้ "when customer scan QR code menu should have a picture" → ตอบ "1" (อ่านว่า "เริ่มข้อ 1 = อัปโหลด")

## 1. ต้นเหตุ

หน้าลูกค้าแสดงรูปได้อยู่แล้ว (`MenuItem.imageUrl` · รายการเมนู · หน้าจาน · เมนูกำลังฮิต) แต่ **ไม่มีจานไหนมีรูป** —
seed ไม่มีรูป และหลังร้านรับได้แค่ลิงก์ ไม่มีทางอัปไฟล์

## 2. ที่ทำ

| ไฟล์ | ทำ |
|---|---|
| `prisma/schema.prisma` + `20260926045428_menu_images` | ตาราง `menu_images` (BYTEA) · SQL มีแค่ CREATE TABLE/INDEX/FK — อ่านก่อน apply แล้ว |
| `lib/menu-image.ts` | `MENU_IMAGE_MAX_BYTES` (2 MB) · `detectImageType()` magic bytes · `menuImageUrl()` — ไม่มี server-only (ฟอร์มใช้ด้วย) |
| `lib/server/menu-image.ts` | `saveMenuImage(staff, bytes)` · `getMenuImage(id)` |
| `app/api/menu-images/route.ts` | POST multipart · 401 ไม่ล็อกอิน · 403 ไม่มีสิทธิ์ · 413 ใหญ่เกิน · 400 ชนิดผิด |
| `app/api/menu-images/[id]/route.ts` | GET ไม่ต้องล็อกอิน · `immutable` · `nosniff` · 404 |
| `menu-forms.tsx` | ปุ่ม "Tải ảnh lên" ใต้ช่องลิงก์ → เติมลิงก์ + พรีวิว (มุมมน) · เช็คขนาด/ชนิดก่อนส่ง · ป้ายช่องเปลี่ยนเป็น "Ảnh món — tải ảnh lên hoặc dán đường dẫn https://" |
| i18n | `error.image_missing/too_large/type_invalid/upload_failed` · `admin.item.imageUpload/Uploading/Uploaded` |
| `scripts/smoke-menu-images.ts` | smoke ชุดที่ 24 · 29 เคส |

**การตัดสินใจหลัก:** ปุ่มอัปโหลด **ไม่บันทึกเมนูเอง** — แค่เติมลิงก์ลงช่องเดิม แล้วกด "Lưu" ผ่าน `upsertMenuItem()` เดิม
→ สิทธิ์เชน/ร้าน · AuditLog · การประกาศเปลี่ยนเมนูทุกร้าน ใช้ของเดิมทั้งหมด ไม่มีทางลัดใหม่

## 3. การตรวจ (ตัวเลขจริง)

- smoke ใหม่: **RED** (โมดูลยังไม่มี) → **29/29** — สิทธิ์ครัว/เสิร์ฟ · JPEG/PNG/WebP ผ่าน · SVG/ข้อความ/ไฟล์ว่าง/WAV(RIFF) ไม่ผ่าน ·
  เกินเพดาน 1 ไบต์ไม่ผ่าน · เท่าเพดานพอดีผ่าน · bytes อ่านกลับตรงทุกไบต์ · tenantId/คนอัปมาจากพนักงาน
- HTTP กับ build จริง: ไม่มี cookie **401** · cookie ครัว **403** · SVG ที่ส่ง `type=image/png` **400** · JPEG จริง 148,924 ไบต์ **200** →
  GET 200 `image/jpeg` + `immutable` + `nosniff` + **bytes เหมือนต้นฉบับ (`cmp`)** · id มั่ว **404** · `/_next/image` ย่อได้ **200**
- ภาพหน้าจอ (เปิดดูเอง): ฟอร์มหลังร้านมีปุ่ม + พรีวิว · หน้าลูกค้า `/t/a1x7qk` รูปขึ้นในรายการ · หน้าจานรูปขึ้นเต็มกว้าง
- ข้อมูลทดสอบล้างแล้ว (imageUrl ของ `seed-item-krapao` กลับเป็น null · ลบแถว `menu_images`)
- ตรวจรวม: ดูหัวข้อ 5

## 4. ยังไม่ทำ

- **รูปจริงของเมนูตัวอย่าง** — รอผู้ใช้ส่ง (ทางเลือก a) · อัปได้เองผ่านหลังร้านแล้ว
- หน้าลูกค้าแบบการ์ดรูปใหญ่ + placeholder (ขั้น B ของสไตล์ Organic) — ตอนนี้รูปในรายการเป็นภาพย่อ 64px
- ลบรูปกำพร้า (อัปแล้วไม่กดบันทึก) · ย่อรูปตอนอัป (`next/image` ย่อตอนแสดงแล้ว)
- ก่อน deploy: ช่องลิงก์ยังรับ `https://` ทุกโดเมน (`images.remotePatterns` เปิดกว้าง — อยู่ในรายการ "ก่อน deploy" เดิม)

## 5. ตรวจรวม

`tsc` ผ่าน · `eslint` 0 error (1 warning เดิมใน `thesis weekly report/_tools/shoot.mjs` ไม่ใช่โค้ดแอป) · `build` ผ่าน ·
**smoke 24 ชุด 1,186/1,186** (เดิม 1,157 + ชุดใหม่ 29)
