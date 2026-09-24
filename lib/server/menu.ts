import "server-only";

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
 * **รูปผลลัพธ์คงเดิม** (`basePrice` · `modifierGroups[].modifierGroup.modifiers[].priceDelta`)
 * แต่ค่าเป็น "ราคาที่ร้านนี้คิดจริง" แล้ว — หน้าจอที่ใช้อยู่จึงไม่ต้องรู้เรื่องราคาของเชน/ของร้าน
 */

export type CustomerMenu = Awaited<ReturnType<typeof getCustomerMenu>>;
export type CustomerMenuItem = Awaited<ReturnType<typeof getCustomerMenuItem>>;

/**
 * เมนูทั้งร้านสำหรับหน้าแรกของลูกค้า — หมวด → รายการ
 *
 * `hasOptions` บอกว่าต้องพาไปหน้ารายละเอียดแทนการใส่ตะกร้าทันที
 */
export async function getCustomerMenu(branch: MenuBranch) {
  const categories = await resolveBranchMenu(branch);

  // หมวดที่เมนูข้างในขายไม่ได้ทั้งหมวดไม่ต้องแสดงหัวข้อค้างไว้ให้ลูกค้างง
  return categories
    .map((category) => ({
      id: category.id,
      name: category.name,
      items: category.items
        .filter((item) => item.sellable)
        .map((item) => ({
          id: item.id,
          name: item.name,
          description: item.description,
          imageUrl: item.imageUrl,
          // sellable ⇒ มีราคา (ไม่มีราคา = เหตุผล no_price)
          basePrice: item.price!,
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
export async function getCustomerMenuItem(branch: MenuBranch, menuItemId: string) {
  const item = await resolveBranchMenuItem(branch, menuItemId);

  if (!item || !item.sellable) {
    return null;
  }

  return {
    id: item.id,
    name: item.name,
    description: item.description,
    imageUrl: item.imageUrl,
    basePrice: item.price!,
    category: { id: item.categoryId, name: item.categoryName },
    modifierGroups: item.groups.map((group) => ({
      modifierGroupId: group.id,
      modifierGroup: {
        id: group.id,
        name: group.name,
        required: group.required,
        minSelect: group.minSelect,
        maxSelect: group.maxSelect,
        modifiers: group.modifiers
          .filter((modifier) => modifier.sellable)
          .map((modifier) => ({ id: modifier.id, name: modifier.name, priceDelta: modifier.price! })),
      },
    })),
  };
}
