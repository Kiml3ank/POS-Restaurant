/**
 * "เปิดค้างนานเกิน" ของโต๊ะและกะ (2026-12-21 · feedback รีวิว UI: ผังโต๊ะขึ้น "41 ngày" · กะเปิดตั้งแต่ 8/11 โดยไม่มีอะไรเตือน)
 *
 * เป็นแค่ **คำเตือนบนจอ** — ไม่ปิดโต๊ะ/ปิดกะให้เอง (ปิดเองแล้วบิลที่ยังไม่จ่ายหายเงียบ ๆ = ช่องล้างบิล)
 * ไฟล์นี้ไม่มี `server-only` เพราะเป็นกติกาล้วน (smoke เรียกตรง)
 */

/** ตรงกับอายุ 3 ชม. ของรอบลูกค้า (`resolveSessionByToken()`) — เลยนี้ไปลูกค้าสแกนสั่งเพิ่มไม่ได้แล้ว แต่บิลยังเปิดอยู่ */
export const LONG_OPEN_TABLE_MINUTES = 180;

/** กะปกติไม่เกินสองช่วงต่อกัน — เกิน 16 ชม. แทบแน่ใจว่าลืมปิดกะของเมื่อวาน (รายงานกะจะรวมยอดข้ามวัน) */
export const STALE_SHIFT_HOURS = 16;

export function isTableOpenLong(openMinutes: number): boolean {
  return openMinutes >= LONG_OPEN_TABLE_MINUTES;
}

export function isShiftStale(openedAt: Date, now: Date): boolean {
  return now.getTime() - openedAt.getTime() >= STALE_SHIFT_HOURS * 3_600_000;
}
