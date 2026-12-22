import { LOCALES, type Locale } from "@/lib/i18n/locales";

/**
 * ชื่อเมนูหลายภาษา (2026-09-26 · ผู้ใช้เจอว่ากด EN บนหน้าลูกค้าแล้วชื่อเมนู/ตัวเลือกไม่เปลี่ยน)
 *
 * เก็บในคอลัมน์ `translations` (Json) ของสี่ตารางเมนู รูป `{ "vi": { "name": "…", "description": "…" } }`
 * — `name` หลักของแถวยังเป็นภาษาหลักของร้าน (อังกฤษ) และเป็นค่าที่ snapshot ลงบิลเสมอ
 *
 * กติกา:
 *   - **อ่านผ่าน `localizedMenuText()` เท่านั้น** — ไม่มีคำแปล/คำแปลว่าง = ใช้ชื่อหลัก (ไม่มีวันขึ้นช่องว่าง)
 *   - คำแปลเป็นของ **จอลูกค้า + จอพนักงาน POS** (เมนู · ตะกร้า · ออร์เดอร์ที่ส่ง · คิดเงิน · จอเสิร์ฟ — ผ่าน `staffLineNames()` 2026-11-25) · จอครัว/ใบที่พิมพ์/รายงานใช้ `nameSnapshot` (ภาษาหลัก) ต่อไป
 *     ครัวต้องอ่านชื่อเดียวกันทุกใบ และบิลที่ปิดแล้วต้องไม่ขยับ
 *   - ไฟล์นี้ไม่มี `server-only` — ฟอร์มหลังร้านใช้ `readMenuTranslation()` เติมค่าเดิมได้
 *   - Json ที่อ่านมาจากฐาน **ห้ามเชื่อรูปร่าง** (แก้ด้วยมือ/ข้อมูลเก่า) — ค่าที่ไม่ใช่ string ถูกมองข้าม
 */

export type MenuTextField = "name" | "description";

/** ภาษาของ `name` หลักในฐาน = อังกฤษ (ผู้ใช้ตัดสิน 2026-12-22 · เดิมเวียดนาม → ย้ายข้อมูลด้วย scripts/migrate-main-name-english.ts) — ไม่ผูกกับภาษาตั้งต้นของจอ (`DEFAULT_LOCALE`) ซึ่งเปลี่ยนได้ */
export const MENU_BASE_LOCALE: Locale = "en";

/**
 * ภาษา "เฉพาะชื่อเมนู" (feedback อาจารย์ 2026-11-07 ข้อ 5) — **ไม่ใช่ภาษาของหน้าจอ**
 *
 * หน้าจอยังมีสองภาษา (vi/en · `LOCALES`) · ภาษาพวกนี้แค่ให้ลูกค้าต่างชาติกดปุ่มดูชื่อ/คำอธิบาย
 * "ของเมนูจานนั้น" ในภาษาตัวเอง โดยไม่แปลทั้งหน้า · เก็บในคอลัมน์ `translations` เดียวกับ `vi`
 * (คีย์ th/lo/zh/ko) — เติมด้วย AI ในหลังร้านแล้วเจ้าของแก้ก่อนบันทึก (`lib/server/dish-translate.ts`)
 * · `zh` = จีนตัวย่อ · ป้ายบนปุ่มเป็นชื่อในภาษานั้นเอง (คนอ่านคือเจ้าของภาษา) ไม่ผ่าน i18n
 */
export const DISH_LANGUAGES = ["th", "lo", "zh", "ko"] as const;

export type DishLanguage = (typeof DISH_LANGUAGES)[number];

export const DISH_LANGUAGE_LABEL: Record<DishLanguage, string> = {
  th: "ไทย",
  lo: "ລາວ",
  zh: "中文",
  ko: "한국어",
};

/** แท็ก BCP 47 สำหรับ `lang=` (เลือกกลีฟถูกชุด โดยเฉพาะจีนตัวย่อ) */
export const DISH_LANGUAGE_TAG: Record<DishLanguage, string> = {
  th: "th",
  lo: "lo",
  zh: "zh-Hans",
  ko: "ko",
};

type TranslationKey = Locale | DishLanguage;

export type MenuTranslations = Partial<Record<TranslationKey, Partial<Record<MenuTextField, string>>>>;

/** ค่าจากฟอร์ม — ภาษา/ช่องที่ **ไม่ได้ส่ง** = คงเดิม · ส่งค่าว่าง = ลบช่องนั้น */
export type TranslationPatch = Partial<Record<TranslationKey, Partial<Record<MenuTextField, string | null | undefined>>>>;

/** ชื่อแปลยาวสุดเท่าชื่อหลัก (กันข้อความยาวเกินจอมือถือ · ไม่ใช่ความปลอดภัย) */
export const MENU_TRANSLATION_MAX = { name: 120, description: 500 } as const;

export function readMenuTranslation(translations: unknown, locale: TranslationKey, field: MenuTextField): string | null {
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

/** ข้อความที่แสดงตามภาษา — ภาษาหลัก (`MENU_BASE_LOCALE`) ใช้ `base` เสมอ · ภาษาอื่นไม่มีคำแปล = `base` */
export function localizedMenuText<T extends string | null>(
  base: T,
  translations: unknown,
  locale: Locale | undefined,
  field: MenuTextField = "name",
): T | string {
  if (!locale || locale === MENU_BASE_LOCALE) {
    return base;
  }

  return readMenuTranslation(translations, locale, field) ?? base;
}

/**
 * รวมค่าจากฟอร์มเป็น Json ที่เก็บได้ — ช่องว่าง = ไม่มีคำแปลภาษานั้น · ไม่มีเลยสักช่อง = `null`
 * เก็บเฉพาะภาษาใน `LOCALES` (ยกเว้นภาษาหลัก `MENU_BASE_LOCALE`) และ `DISH_LANGUAGES` — คีย์อื่นถูกทิ้ง
 * · การบันทึกจากฟอร์มใช้ `applyTranslationPatch()` ซึ่งไม่ลบภาษาที่ฟอร์มไม่ได้ส่ง
 */
export function buildMenuTranslations(input: TranslationPatch): MenuTranslations | null {
  const out: MenuTranslations = {};
  const keys: TranslationKey[] = [...LOCALES.filter((locale) => locale !== MENU_BASE_LOCALE), ...DISH_LANGUAGES];

  for (const locale of keys) {
    const fields: Partial<Record<MenuTextField, string>> = {};

    for (const field of ["name", "description"] as const) {
      const value = input[locale]?.[field]?.trim();
      if (value) fields[field] = value.slice(0, MENU_TRANSLATION_MAX[field]);
    }

    if (Object.keys(fields).length > 0) out[locale] = fields;
  }

  return Object.keys(out).length > 0 ? out : null;
}

/**
 * เขียนค่าจากฟอร์มทับคำแปลเดิม **เฉพาะช่องที่ฟอร์มส่งมา** — ฟอร์มที่มีแค่ช่อง EN ต้องไม่ลบชื่อลาว
 * (เคยลบ: ฟอร์มหมวด/กลุ่ม/โปรแทนที่ทั้งคอลัมน์ · เจอ 2026-12-22) · `current` มาจากฐาน ห้ามเชื่อรูปร่าง
 */
export function applyTranslationPatch(current: unknown, patch: TranslationPatch): MenuTranslations | null {
  const merged: TranslationPatch = {};

  for (const key of [...LOCALES, ...DISH_LANGUAGES] as TranslationKey[]) {
    merged[key] = {
      name: readMenuTranslation(current, key, "name"),
      description: readMenuTranslation(current, key, "description"),
    };

    for (const field of ["name", "description"] as const) {
      const value = patch[key]?.[field];
      if (value !== undefined) merged[key][field] = value;
    }
  }

  return buildMenuTranslations(merged);
}

/** คำแปลเฉพาะเมนูที่มีอยู่จริง (มีชื่อแปล) ตามลำดับ `DISH_LANGUAGES` — ปุ่ม "แปลเมนู" ของลูกค้าแสดงเฉพาะภาษาเหล่านี้ */
export function dishTranslations(
  translations: unknown,
): { lang: DishLanguage; name: string; description: string | null }[] {
  return DISH_LANGUAGES.flatMap((lang) => {
    const name = readMenuTranslation(translations, lang, "name");
    return name ? [{ lang, name, description: readMenuTranslation(translations, lang, "description") }] : [];
  });
}
