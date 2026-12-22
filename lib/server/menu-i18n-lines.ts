import "server-only";

import type { Locale } from "@/lib/i18n/locales";
import { MENU_BASE_LOCALE, readMenuTranslation } from "@/lib/menu-i18n";
import { prisma } from "@/lib/server/db";

/**
 * ชื่อแปลของบรรทัดในตะกร้า/ออร์เดอร์ **สำหรับแสดงบนจอ** — จอลูกค้า (2026-09-26) และจอพนักงาน POS
 * (ตะกร้า · ออร์เดอร์ที่ส่งแล้ว · หน้าคิดเงิน · จอเสิร์ฟ · 2026-11-25 ผู้ใช้เลือกทาง ก ของ
 * `archive/report/2026-11-10-bug-pos-vietnamese-line-names.md`)
 *
 * **ไม่ใช้กับ:** ใบที่พิมพ์ (ใบก่อนจ่าย/ใบเสร็จ = เอกสาร ต้องเป็น snapshot) · จอครัว (ผู้ใช้เลือกให้ทุกจอครัวอ่านชื่อหลักเดียวกัน) · รายงาน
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

  if (locale === MENU_BASE_LOCALE || lines.length === 0) {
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

/** ตัวหาชื่อตามภาษาจอ — ไม่มีคำแปล/ภาษาหลัก = คืนชื่อ snapshot ที่ส่งมา (ไม่มีทางได้ช่องว่าง) */
export type LineNameLookup = {
  item(menuItemId: string, snapshot: string): string;
  modifier(modifierId: string, snapshot: string): string;
};

/**
 * รูปที่จอพนักงานใช้ — query เดียวต่อหน้า แล้วส่งตัวหาชื่อลงไปให้คอมโพเนนต์ลูก (server component ล้วน ไม่ข้ามไป client)
 * · ข้อเสียที่ยอมรับ (ทาง ก): แก้คำแปลหลังสั่ง จอจะแสดงคำแปลใหม่ — ชื่อหลักใน snapshot และใบที่พิมพ์ไม่ขยับ
 */
export async function staffLineNames(
  tenantId: string,
  lines: { menuItemId: string; modifierIds: string[] }[],
  locale: Locale,
): Promise<LineNameLookup> {
  const names = await getLineNameTranslations(
    tenantId,
    lines.map((line) => ({ menuItemId: line.menuItemId, modifiers: line.modifierIds.map((modifierId) => ({ modifierId })) })),
    locale,
  );

  return {
    item: (menuItemId, snapshot) => names.items.get(menuItemId) ?? snapshot,
    modifier: (modifierId, snapshot) => names.modifiers.get(modifierId) ?? snapshot,
  };
}
