import "server-only";

import type { Currency } from "@/lib/generated/prisma/enums";

/**
 * ด่านเดียวของ "ร้านนี้มองเห็นแถวเมนูไหน" (spec เมนูกลางของเชน §3.1)
 *
 * แถวเมนูมีเจ้าของสองแบบ: `branchId = null` = ของเชน (ทุกร้านในเชนเห็น) ·
 * `branchId` มีค่า = ของร้านนั้นร้านเดียว — กฎ "ทุก query กรอง staff.branchId" ของตารางอื่น
 * **ใช้กับตารางเมนูไม่ได้แล้ว** (จะมองไม่เห็นเมนูเชนทั้งหมด) ห้ามเขียนเงื่อนไขนี้เองที่อื่น
 */
export type MenuBranch = { id: string; tenantId: string; currency: Currency };
export type MenuOwner = "chain" | "branch";

export function menuScopeFor(branch: Pick<MenuBranch, "id" | "tenantId">) {
  return {
    tenantId: branch.tenantId,
    OR: [{ branchId: null }, { branchId: branch.id }],
  };
}

/** แถวของเจ้าของคนเดียว — ใช้ตอนเรียงลำดับ/หาเลขลำดับถัดไป (ของเชนเรียงกับของเชน ของร้านเรียงกับของร้าน) */
export function ownerScope(branch: Pick<MenuBranch, "id" | "tenantId">, owner: MenuOwner) {
  return { tenantId: branch.tenantId, branchId: owner === "chain" ? null : branch.id };
}

export function ownerOf(row: { branchId: string | null }): MenuOwner {
  return row.branchId === null ? "chain" : "branch";
}
