import type { Locale } from "@/lib/i18n/locales";
import { localizedMenuText, readMenuTranslation } from "@/lib/menu-i18n";

/**
 * ชื่อร้าน (สาขา) ตามภาษาของจอ (ผู้ใช้สั่ง 2026-11-10 — กด EN แล้วหัวจอยังขึ้น "Chi nhánh trung tâm")
 *
 * คำแปลอยู่ในคอลัมน์ `Branch.translations` รูปเดียวกับเมนู (`{ "en": { "name": "…" } }`) จึงใช้ตัวอ่านของเมนูซ้ำ
 * — ไม่มีคำแปล/ว่าง = ใช้ `name` หลักเสมอ (ไม่มีวันขึ้นช่องว่าง)
 *
 * ใช้กับ **จอ** เท่านั้น · ใบเสร็จพิมพ์ `Receipt.sellerBranchName` (snapshot ชื่อหลัก ณ วันออกใบ) ต่อไป
 * · ฟอร์มแก้ชื่อในหลังร้านต้องใช้ `name` ดิบ (ไม่งั้นแก้ตอนจอเป็น EN แล้วชื่ออังกฤษไปทับชื่อหลัก)
 *
 * ไม่มี `server-only` — client component (หัวจอ/หน้าล็อกอิน) ใช้ได้
 */
export function branchDisplayName(
  branch: { name: string; translations?: unknown },
  locale: Locale | undefined,
): string {
  return localizedMenuText(branch.name, branch.translations, locale);
}

/** ค่าเดิมของช่อง "ชื่อภาษาอังกฤษ/ลาว" ในฟอร์มหลังร้าน */
export function branchTranslatedName(translations: unknown, lang: "en" | "lo"): string {
  return readMenuTranslation(translations, lang, "name") ?? "";
}
