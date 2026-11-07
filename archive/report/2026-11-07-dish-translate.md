# 2026-11-07 · แปลชื่อเมนูรายจาน ไทย · ลาว · จีน · เกาหลี (feedback อาจารย์รอบ 2 · ข้อ 5)

สาขางาน `feat/bill-number-order-time` (ต่อจากก้อน 1-2 · ยังไม่ commit)

## โจทย์ (ผู้ใช้อธิบายข้อ 5 "fix name of menu")

> หน้าเมนูแสดงภาษาเดียว แต่แต่ละเมนูมีปุ่มแปลเป็นไทย ลาว จีน เกาหลี — ไม่ต้องแปลทั้งหน้า แค่เมนูนั้น

ผู้ใช้เลือก: **AI เติมในหลังร้าน + เจ้าของแก้ก่อนบันทึก** · ภาษา ไทย/ลาว/จีน/เกาหลี · ยืนยันว่านี่คือข้อ 5 ของอาจารย์

## ออกแบบ

- **ภาษาเฉพาะเมนู ≠ ภาษาจอ** — จอยังมี vi/en (`LOCALES`) · `DISH_LANGUAGES = th, lo, zh, ko` ใน `lib/menu-i18n.ts`
  เก็บในคอลัมน์ `translations` เดิม (คีย์ใหม่ข้าง `en`) → **ไม่มี migration**
- ป้ายภาษาเป็นชื่อในภาษานั้นเอง (ไทย · ລາວ · 中文 · 한국어) ไม่ผ่าน i18n · `lang=` ตามแท็ก BCP 47 (`zh-Hans`)
- **AI อยู่ฝั่งหลังร้านเท่านั้น** — ลูกค้ากดแล้วเห็นของที่บันทึกไว้ทันที (ไม่รอ · ไม่มีค่าใช้จ่าย · AI ล่มก็ไม่กระทบ)

## สิ่งที่ทำ

| ส่วน | ไฟล์ |
|---|---|
| ภาษา/ป้าย/แท็ก · `buildMenuTranslations()` รับภาษาใหม่ · `dishTranslations()` | `lib/menu-i18n.ts` |
| เรียก Claude (`@anthropic-ai/sdk` 1.6 · `claude-opus-5-5` · effort low · structured output zod · `fallbacks: "default"`) | `lib/server/dish-translate.ts` |
| action `translateDishAction` (ไม่บันทึก) · `saveMenuItemAction` ส่ง `name_<lang>`/`description_<lang>` | `app/(admin)/admin/actions.ts` |
| ช่องสี่ภาษา + ปุ่ม "Tự dịch bằng AI" ในฟอร์มเมนู | `app/(admin)/admin/_components/menu-forms.tsx` (`DishLanguageFields`) |
| ปุ่ม 🌐 "Dịch tên món" + ชิปภาษาบนหน้าจาน | `app/(customer)/t/[tableCode]/_components/dish-translate.tsx` |
| `dishTranslations` ในข้อมูลหน้าจาน | `lib/server/menu.ts` |

- ด่าน `translateDish()`: `canEditMenu` → ชื่อว่าง → ไม่มีกุญแจ (ไม่ยิง API) · คืน `errorKey` (`error.ai_not_configured` ·
  `error.ai_name_required` · `error.ai_translate_failed`) · 401/403 จาก API = ไม่ได้ตั้งค่า · ที่เหลือ = ลองใหม่
- คีย์ใหม่: `admin.i18n.dishLanguages*` · `admin.i18n.autoTranslate/translating/translated/dishName/dishDescription` · `customer.translate.*`
- `.env.example` เพิ่ม `ANTHROPIC_API_KEY=`

## ตรวจ

- `tsc` ✓ · `eslint` ทั้งโปรเจกต์ ✓ · `build` ✓ · `smoke:all` **27/27** (smoke:menu-i18n 36 เคส · เพิ่ม 12)
- ภาพจอ build จริง: หน้าจาน 390px ปิด/ไทย/ลาว/จีน (vi) · เกาหลี (en) — จอยังเป็น vi/en ชื่อจานเดิมไม่เปลี่ยน ·
  หลังร้าน 1440 (en) กดปุ่ม AI → ขึ้น "missing API key" · หลังร้าน 390 (vi)
- **กดบันทึกผ่านฟอร์มจริง** แล้วอ่านฐาน: en + th + lo + zh + ko อยู่ครบ (ชื่อช่องตรงกับ action)
- ข้อมูลทดสอบ (คำแปลสี่ภาษาบน `seed-item-tomyum`) คืนค่าเดิมแล้ว — การกดบันทึกทดสอบเขียน AuditLog `menu_item.update` หนึ่งแถว (ฐาน dev)

## ยังไม่ได้ทดสอบ

- **การเรียก AI จริง** — เครื่องนี้ไม่มี `ANTHROPIC_API_KEY` · ต้องใส่กุญแจใน `.env` แล้วรีสตาร์ท server จึงกดปุ่มแปลได้
  (ทดสอบแล้วเฉพาะด่านก่อนเรียก API และการแสดงผล/บันทึก)

## ภาคต่อ: เขียนคำแปลเองลง seed (ผู้ใช้ขอ · บัญชี AI ไม่มีเครดิต)

- ใส่ `ANTHROPIC_API_KEY` แล้ว เรียกจริงได้ถึง API แต่ตอบ 400 *"credit balance is too low"* → ปุ่มขึ้น `error.ai_translate_failed`
  (โค้ดถูก · ต้องเติมเครดิตที่ console.anthropic.com → Plans & Billing)
- ผู้ใช้ขอให้ "เขียนแล้วบันทึกลงฐาน" → `prisma/seed-dish-translations.ts` คำแปลไทย/ลาว/จีน/เกาหลีครบ **31 จาน** (เขียนจากต้นฉบับเวียดนาม)
  · `seed.ts` รวมกับ `MENU_EN` ผ่าน `menuItemTranslations()` · `npm run db:seed` แล้ว: 31/31 จานมีครบสี่ภาษา + อังกฤษไม่หาย
- ⚠ ภาษาลาวควรให้เจ้าของภาษาตรวจ · ชื่อจานเวียดนามที่ไม่มีคำตรงใช้ทับศัพท์ + วงเล็บอธิบาย · แก้รายจานได้ในหลังร้าน
- `smoke:all` 27/27 หลัง seed
