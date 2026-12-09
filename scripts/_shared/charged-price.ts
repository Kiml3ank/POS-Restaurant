import { resolveBranchMenuItem } from "@/lib/server/menu-resolve";
import type { MenuBranch } from "@/lib/server/menu-scope";

/**
 * ราคาฐานที่ร้านนี้ "คิดจริง" ตอนนี้ — หลังโปรโมชัน (ถ้ามี) · ไม่รวมตัวเลือก
 *
 * smoke ที่คาดหวังยอดจาก `menuItem.basePrice` ดิบจะแดงทันทีที่เจ้าของเปิดโปรในฐาน dev (เจอ 2026-09-29:
 * "Giờ vàng đồ uống" −20% ทำให้ smoke:order/smoke:bill แดง 6 เคสทั้งที่โค้ดถูก) — อ่านจาก resolver ตัวเดียวกับตะกร้าแทน
 */
export async function chargedBasePrice(branch: MenuBranch, menuItemId: string): Promise<number> {
  const item = await resolveBranchMenuItem(branch, menuItemId);

  if (!item || item.price === null) {
    throw new Error(`เมนู ${menuItemId} ไม่มีราคาในร้านนี้`);
  }

  return item.promoPrice ?? item.price;
}

/**
 * ตัวเลือกตัวแรกในกลุ่มที่ร้านนี้ "ขายได้จริง" ตอนนี้ — อ่านจาก resolver ตัวเดียวกับตะกร้า
 *
 * smoke ที่ใส่ id ตัวเลือกไว้ตายตัวจะแดงทันทีที่มีคนกดหยุดขายตัวเลือกนั้นในหลังร้าน (เจอ 2026-11-25:
 * "cay vừa/cay nhiều" ถูกหยุดระดับเชน → smoke:order ได้ modifier_group_required ทั้งที่โค้ดถูก)
 */
export async function sellableModifierIn(branch: MenuBranch, menuItemId: string, groupId: string): Promise<string> {
  const item = await resolveBranchMenuItem(branch, menuItemId);
  const modifier = item?.groups.find((group) => group.id === groupId)?.modifiers.find((m) => m.sellable);

  if (!modifier) {
    throw new Error(`กลุ่ม ${groupId} ของเมนู ${menuItemId} ไม่มีตัวเลือกที่ขายได้ในร้านนี้ — เปิดขายในหลังร้านก่อนรัน smoke`);
  }

  return modifier.id;
}
