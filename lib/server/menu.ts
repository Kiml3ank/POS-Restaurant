import "server-only";

import type { Locale } from "@/lib/i18n/locales";
import { dishTranslations, localizedMenuText } from "@/lib/menu-i18n";
import { prisma } from "@/lib/server/db";
import { resolveBranchMenu, resolveBranchMenuItem } from "@/lib/server/menu-resolve";
import type { MenuBranch } from "@/lib/server/menu-scope";

/**
 * การอ่านเมนูฝั่งลูกค้า (บทที่ 6) — และหน้าจอสั่งของ POS ที่ใช้ร่วมกัน
 *
 * กฎสองข้อของไฟล์นี้:
 *   1. ลูกค้าเห็นเฉพาะของที่ `sellable` — หมวดปิด · ของหมด · ร้านไม่ขาย · ไม่มีราคา/ไม่มีครัว
 *      ต้องไม่โผล่บนมือถือลูกค้าเลย ไม่ใช่ให้กดแล้วค่อยเด้ง error
 *      ตัวตัดสินอยู่ที่ `menu-resolve.ts` ที่เดียว (เมนูกลางของเชน) — ไฟล์นี้แค่กรองและจัดรูป
 *   2. ดึงครั้งเดียวจบ ไม่ยิงทีละเมนูในลูป (N+1) เพราะลูกค้าอยู่บนเน็ตมือถือ
 *      ที่อาจอ่อนมาก ทุก roundtrip คือเวลารอที่เห็นได้ด้วยตา
 *
 * **ภาษา (`locale`):** ชื่อ/คำอธิบายที่คืนเป็นภาษาที่ขอ ถ้ามีคำแปล (`lib/menu-i18n.ts`) ไม่มี = ชื่อหลัก · ไม่ส่ง = ชื่อหลัก
 * — ใช้แสดงเท่านั้น · ชื่อที่ snapshot ลงบิล (ครัว/ใบเสร็จ) มาจาก `addToCart()` ซึ่งอ่านชื่อหลักจาก `menu-resolve.ts` เอง
 *
 * **รูปผลลัพธ์คงเดิม** (`basePrice` · `modifierGroups[].modifierGroup.modifiers[].priceDelta`)
 * แต่ค่าเป็น "ราคาที่ร้านนี้คิดจริง" แล้ว — หน้าจอที่ใช้อยู่จึงไม่ต้องรู้เรื่องราคาของเชน/ของร้าน
 * · มีโปร (2026-09-29): `basePrice` = ราคาหลังโปร · `listPrice` = ราคาก่อนลด (null = ไม่มีโปร) · `promotionName` ตามภาษา
 */

export type CustomerMenu = Awaited<ReturnType<typeof getCustomerMenu>>;
export type CustomerMenuItem = Awaited<ReturnType<typeof getCustomerMenuItem>>;

/**
 * เมนูทั้งร้านสำหรับหน้าแรกของลูกค้า — หมวด → รายการ
 *
 * `hasOptions` บอกว่าต้องพาไปหน้ารายละเอียดแทนการใส่ตะกร้าทันที
 */
export async function getCustomerMenu(branch: MenuBranch, locale?: Locale) {
  const categories = await resolveBranchMenu(branch);
  const cutouts = await cutoutImageUrls(categories.flatMap((category) => category.items.map((item) => item.imageUrl)));

  // หมวดที่เมนูข้างในขายไม่ได้ทั้งหมวดไม่ต้องแสดงหัวข้อค้างไว้ให้ลูกค้างง
  return categories
    .map((category) => ({
      id: category.id,
      name: localizedMenuText(category.name, category.translations, locale),
      items: category.items
        .filter((item) => item.sellable)
        .map((item) => ({
          id: item.id,
          name: localizedMenuText(item.name, item.translations, locale),
          description: localizedMenuText(item.description, item.translations, locale, "description"),
          imageUrl: item.imageUrl,
          imageCutout: item.imageUrl !== null && cutouts.has(item.imageUrl),
          // sellable ⇒ มีราคา (ไม่มีราคา = เหตุผล no_price) · ราคาที่คิดจริงหลังโปร — จอเดิมที่อ่าน basePrice ได้ราคาถูกเอง
          basePrice: item.promoPrice ?? item.price!,
          listPrice: item.promotion ? item.price! : null,
          promotionName: item.promotion
            ? localizedMenuText(item.promotion.name, item.promotion.translations, locale)
            : null,
          hasOptions: item.groups.length > 0,
        })),
    }))
    .filter((category) => category.items.length > 0);
}

/**
 * เมนูหนึ่งรายการพร้อมกลุ่มตัวเลือกครบชั้น สำหรับหน้ารายละเอียด/หน้าเลือกตัวเลือก
 *
 * บังคับส่งร้านเข้ามาด้วยเสมอ แม้จะรู้ id ของเมนูอยู่แล้ว เพื่อกันไม่ให้
 * ลูกค้าที่โต๊ะร้าน A ยิง id เมนูของร้าน B เข้ามาสั่งได้ (multi-tenant)
 */
export async function getCustomerMenuItem(branch: MenuBranch, menuItemId: string, locale?: Locale) {
  const item = await resolveBranchMenuItem(branch, menuItemId);

  if (!item || !item.sellable) {
    return null;
  }

  return {
    id: item.id,
    name: localizedMenuText(item.name, item.translations, locale),
    description: localizedMenuText(item.description, item.translations, locale, "description"),
    /** ชื่อ/คำอธิบายในภาษาเฉพาะเมนู (ไทย/ลาว/จีน/เกาหลี) ที่มีอยู่จริง — ปุ่ม "แปลเมนู" ของหน้าจาน (2026-11-07) */
    dishTranslations: dishTranslations(item.translations),
    imageUrl: item.imageUrl,
    imageCutout: item.imageUrl !== null && (await cutoutImageUrls([item.imageUrl])).has(item.imageUrl),
    basePrice: item.promoPrice ?? item.price!,
    listPrice: item.promotion ? item.price! : null,
    promotionName: item.promotion ? localizedMenuText(item.promotion.name, item.promotion.translations, locale) : null,
    category: { id: item.categoryId, name: localizedMenuText(item.categoryName, item.categoryTranslations, locale) },
    modifierGroups: item.groups.map((group) => ({
      modifierGroupId: group.id,
      modifierGroup: {
        id: group.id,
        name: localizedMenuText(group.name, group.translations, locale),
        required: group.required,
        minSelect: group.minSelect,
        maxSelect: group.maxSelect,
        modifiers: group.modifiers
          .filter((modifier) => modifier.sellable)
          .map((modifier) => ({
            id: modifier.id,
            name: localizedMenuText(modifier.name, modifier.translations, locale),
            priceDelta: modifier.price!,
            imageUrl: modifier.imageUrl,
          })),
      },
    })),
  };
}

/**
 * URL รูปเมนูชุดไหนเป็น "รูปตัดพื้นหลัง" (`MenuImage.isCutout`) — query เดียวทั้งหน้า ไม่ยิงทีละจาน
 * · รับเฉพาะ URL รูปที่อัปขึ้นระบบ (`/api/menu-images/<id>`) · URL ภายนอกถือว่าเป็นรูปถ่ายธรรมดา
 */
async function cutoutImageUrls(urls: (string | null)[]): Promise<Set<string>> {
  const byId = new Map<string, string>();
  for (const url of urls) {
    const id = url?.match(/^\/api\/menu-images\/([A-Za-z0-9_-]+)$/)?.[1];
    if (url && id) byId.set(id, url);
  }
  if (byId.size === 0) return new Set();
  const rows = await prisma.menuImage.findMany({
    where: { id: { in: [...byId.keys()] }, isCutout: true },
    select: { id: true },
  });
  return new Set(rows.map((row) => byId.get(row.id)!));
}
