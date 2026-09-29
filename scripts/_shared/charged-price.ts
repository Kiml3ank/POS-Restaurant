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
