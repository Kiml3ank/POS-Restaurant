/**
 * cookie ของการจำเครื่องลูกค้า (ขั้นที่ 4 · opt-in)
 *
 * ไม่มี `server-only` — กฎเดียวกับ cookie อื่น (`lib/*-cookie.ts`): ค่าคงที่ + ฟังก์ชันบริสุทธิ์ที่ smoke เรียกตรงได้
 *
 * - `pos_guest` = กุญแจสุ่มของเครื่อง **ตั้งเมื่อกด "Đồng ý" เท่านั้น** · ฐานเก็บแค่ hash ของมัน
 * - `pos_guest_no` = รายการ tenantId ที่เครื่องนี้ปฏิเสธ — ความยินยอมเป็นรายเชน แต่ทุกเชนใช้โดเมนเดียวกัน
 *   cookie จึงต้องจำว่า "ปฏิเสธเชนไหน" ไม่ใช่แค่ "ปฏิเสธแล้ว"
 */
export const GUEST_KEY_COOKIE = "pos_guest";
export const GUEST_DECLINED_COOKIE = "pos_guest_no";

/** 400 วัน = เพดานอายุ cookie ของเบราว์เซอร์ (ตั้งนานกว่านี้ก็ถูกตัดเหลือเท่านี้) */
export const GUEST_COOKIE_MAX_AGE = 400 * 24 * 60 * 60;

/** จำการปฏิเสธได้สูงสุดกี่เชน — เกินแล้วลืมตัวเก่าสุด (cookie มีเพดานขนาด) */
const MAX_DECLINED = 20;

/** ค่าเสีย/ว่าง = รายการว่าง (ไม่ throw) — cookie เป็นของที่ผู้ใช้แก้เองได้ */
export function parseDeclined(raw: string | undefined | null): string[] {
  if (!raw) {
    return [];
  }

  return raw
    .split(",")
    .map((id) => id.trim())
    .filter((id) => /^[A-Za-z0-9_-]{1,64}$/.test(id))
    .slice(-MAX_DECLINED);
}

export function serializeDeclined(list: string[]): string {
  return list.join(",");
}

/** เพิ่มเชนเข้ารายการปฏิเสธ (ย้ายไปท้ายสุดถ้ามีอยู่แล้ว) · เกินเพดานตัดตัวเก่าสุด */
export function withDeclined(list: string[], tenantId: string): string[] {
  return [...list.filter((id) => id !== tenantId), tenantId].slice(-MAX_DECLINED);
}

export function withoutDeclined(list: string[], tenantId: string): string[] {
  return list.filter((id) => id !== tenantId);
}
