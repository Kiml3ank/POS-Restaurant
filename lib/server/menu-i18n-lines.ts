import "server-only";

import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n/locales";
import { readMenuTranslation } from "@/lib/menu-i18n";
import { prisma } from "@/lib/server/db";

/**
 * ชื่อแปลของบรรทัดในตะกร้า/ออร์เดอร์ **สำหรับหน้าจอลูกค้าเท่านั้น** (2026-09-26)
 *
 * บรรทัดบิลเก็บ `nameSnapshot` (ชื่อหลัก ณ เวลาสั่ง) ซึ่งจอครัว/ใบเสร็จ/รายงานใช้ต่อไปเหมือนเดิม — ไฟล์นี้ไม่แตะบิล
 * แค่หาคำแปล "ของเมนูตัวเดียวกัน" ด้วย `menuItemId`/`modifierId` ให้ลูกค้าที่เลือกภาษาอื่นอ่านตะกร้าของตัวเองออก
 * · ไม่มีคำแปล/ภาษาหลัก = คืน snapshot (ผู้เรียกใช้ `?? line.nameSnapshot` ไม่ต้องเช็คเอง)
 * · กรองด้วย `tenantId` ของโต๊ะเสมอ (id ไม่ซ้ำอยู่แล้ว แต่ไม่อ่านข้ามเชนตามกฎ multi-tenant)
 */
export async function getLineNameTranslations(
  tenantId: string,
  lines: { menuItemId: string; modifiers: { modifierId: string }[] }[],
  locale: Locale,
) {
  const items = new Map<string, string>();
  const modifiers = new Map<string, string>();

  if (locale === DEFAULT_LOCALE || lines.length === 0) {
    return { items, modifiers };
  }

  const itemIds = [...new Set(lines.map((line) => line.menuItemId))];
  const modifierIds = [...new Set(lines.flatMap((line) => line.modifiers.map((modifier) => modifier.modifierId)))];

  const [itemRows, modifierRows] = await Promise.all([
    prisma.menuItem.findMany({ where: { tenantId, id: { in: itemIds } }, select: { id: true, translations: true } }),
    modifierIds.length > 0
      ? prisma.modifier.findMany({ where: { tenantId, id: { in: modifierIds } }, select: { id: true, translations: true } })
      : Promise.resolve([]),
  ]);

  for (const row of itemRows) {
    const name = readMenuTranslation(row.translations, locale, "name");
    if (name) items.set(row.id, name);
  }

  for (const row of modifierRows) {
    const name = readMenuTranslation(row.translations, locale, "name");
    if (name) modifiers.set(row.id, name);
  }

  return { items, modifiers };
}
