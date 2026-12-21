/**
 * ตัวกรองผังโต๊ะ `/pos?filter=` (2026-12-21) — ชิปสถานะเหนือผังกดแล้วเหลือเฉพาะโต๊ะกลุ่มนั้น
 *
 * อยู่ใน URL ไม่ใช่ state ฝั่ง client: `<LiveRefresh>` สั่ง refresh แล้วตัวกรองยังอยู่ ·
 * ตรรกะล้วน ไม่แตะฐาน จึงไม่มี `server-only` (ทดสอบใน `smoke:tables`)
 */
export type TableMapFilter = "ready" | "bill" | "empty";

const FILTERS: readonly TableMapFilter[] = ["ready", "bill", "empty"];

/** ค่าที่อ่านไม่ออก (สะกดผิด · ส่งซ้ำสองตัว · ไม่มี) = ไม่กรอง — ผังต้องไม่พังเพราะ URL แปลก */
export function parseTableMapFilter(raw: string | string[] | undefined): TableMapFilter | null {
  if (typeof raw !== "string") return null;
  return FILTERS.find((filter) => filter === raw) ?? null;
}

export function matchesTableMapFilter(
  table: { session: unknown | null; readyItems: number; billRequestedAt: Date | null },
  filter: TableMapFilter | null,
): boolean {
  switch (filter) {
    case "ready":
      return table.readyItems > 0;
    case "bill":
      return table.billRequestedAt !== null;
    case "empty":
      return table.session === null;
    case null:
      return true;
  }
}
