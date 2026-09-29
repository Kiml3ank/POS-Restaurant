import { DEFAULT_LOCALE, LOCALES, type Locale } from "@/lib/i18n/locales";

/**
 * ชื่อเมนูหลายภาษา (2026-09-26 · ผู้ใช้เจอว่ากด EN บนหน้าลูกค้าแล้วชื่อเมนู/ตัวเลือกไม่เปลี่ยน)
 *
 * เก็บในคอลัมน์ `translations` (Json) ของสี่ตารางเมนู รูป `{ "en": { "name": "…", "description": "…" } }`
 * — `name` หลักของแถวยังเป็นภาษาหลักของร้าน (ข้อมูล dev = เวียดนาม) และเป็นค่าที่ snapshot ลงบิลเสมอ
 *
 * กติกา:
 *   - **อ่านผ่าน `localizedMenuText()` เท่านั้น** — ไม่มีคำแปล/คำแปลว่าง = ใช้ชื่อหลัก (ไม่มีวันขึ้นช่องว่าง)
 *   - คำแปลเป็นของ **หน้าจอลูกค้า/เมนูบน POS** เท่านั้น · จอครัว/ใบเสร็จ/รายงานใช้ `nameSnapshot` (ภาษาหลัก) ต่อไป
 *     ครัวต้องอ่านชื่อเดียวกันทุกใบ และบิลที่ปิดแล้วต้องไม่ขยับ
 *   - ไฟล์นี้ไม่มี `server-only` — ฟอร์มหลังร้านใช้ `readMenuTranslation()` เติมค่าเดิมได้
 *   - Json ที่อ่านมาจากฐาน **ห้ามเชื่อรูปร่าง** (แก้ด้วยมือ/ข้อมูลเก่า) — ค่าที่ไม่ใช่ string ถูกมองข้าม
 */

export type MenuTextField = "name" | "description";

export type MenuTranslations = Partial<Record<Locale, Partial<Record<MenuTextField, string>>>>;

/** ชื่อแปลยาวสุดเท่าชื่อหลัก (กันข้อความยาวเกินจอมือถือ · ไม่ใช่ความปลอดภัย) */
export const MENU_TRANSLATION_MAX = { name: 120, description: 500 } as const;

export function readMenuTranslation(translations: unknown, locale: Locale, field: MenuTextField): string | null {
  if (typeof translations !== "object" || translations === null || Array.isArray(translations)) {
    return null;
  }

  const entry = (translations as Record<string, unknown>)[locale];

  if (typeof entry !== "object" || entry === null) {
    return null;
  }

  const value = (entry as Record<string, unknown>)[field];

  return typeof value === "string" && value.trim() !== "" ? value : null;
}

/** ข้อความที่แสดงตามภาษา — ภาษาหลัก (`DEFAULT_LOCALE`) ใช้ `base` เสมอ · ภาษาอื่นไม่มีคำแปล = `base` */
export function localizedMenuText<T extends string | null>(
  base: T,
  translations: unknown,
  locale: Locale | undefined,
  field: MenuTextField = "name",
): T | string {
  if (!locale || locale === DEFAULT_LOCALE) {
    return base;
  }

  return readMenuTranslation(translations, locale, field) ?? base;
}

/**
 * รวมค่าจากฟอร์มเป็น Json ที่เก็บได้ — ช่องว่าง = ไม่มีคำแปลภาษานั้น · ไม่มีเลยสักช่อง = `null`
 * ภาษาที่ไม่อยู่ใน `LOCALES` หรือเป็นภาษาหลัก (`DEFAULT_LOCALE`) ไม่ถูกเก็บ
 */
export function buildMenuTranslations(
  input: Partial<Record<Locale, Partial<Record<MenuTextField, string | null | undefined>>>>,
): MenuTranslations | null {
  const out: MenuTranslations = {};

  for (const locale of LOCALES) {
    if (locale === DEFAULT_LOCALE) continue;

    const fields: Partial<Record<MenuTextField, string>> = {};

    for (const field of ["name", "description"] as const) {
      const value = input[locale]?.[field]?.trim();
      if (value) fields[field] = value.slice(0, MENU_TRANSLATION_MAX[field]);
    }

    if (Object.keys(fields).length > 0) out[locale] = fields;
  }

  return Object.keys(out).length > 0 ? out : null;
}
