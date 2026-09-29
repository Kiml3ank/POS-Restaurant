/**
 * "ตอนนี้" ตามเวลาของร้าน — วัน · วันในสัปดาห์ · นาทีของวัน (spec โปรโมชัน 2026-09-29 §4.1)
 *
 * ไม่มี `import "server-only"`: ฟอร์มหลังร้านใช้ `minuteFromTime`/`timeFromMinute` ด้วย
 * แต่ `branchClock()` เรียกฝั่ง server เท่านั้น — ใช้ Intl เพื่ออ่านเขตเวลา ไม่ใช่จัดรูปตัวเลขบนจอ
 * จึงไม่เกิด hydration mismatch แบบที่ `formatAmount()` ต้องหลบ
 *
 * `dayKey` ต้องตรงกับ `branchDayKey()` ใน lib/branch-day.ts เสมอ (smoke:promotions หัวข้อ A ตรวจ)
 */

export type WeekdayCode = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";

export const WEEKDAY_ORDER: readonly WeekdayCode[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

/** ทุกวัน (จันทร์=1 … อาทิตย์=64) */
export const ALL_WEEKDAYS = 127;

export function weekdayBit(code: WeekdayCode): number {
  return 1 << WEEKDAY_ORDER.indexOf(code);
}

export type BranchClock = { dayKey: string; weekdayBit: number; minute: number };

const SHORT_TO_CODE: Record<string, WeekdayCode> = {
  Mon: "mon",
  Tue: "tue",
  Wed: "wed",
  Thu: "thu",
  Fri: "fri",
  Sat: "sat",
  Sun: "sun",
};

export function branchClock(timezone: string, at: Date = new Date()): BranchClock {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";

  return {
    dayKey: `${part("year")}-${part("month")}-${part("day")}`,
    weekdayBit: weekdayBit(SHORT_TO_CODE[part("weekday")]),
    // บาง runtime คืน "24" ตอนเที่ยงคืนแม้ขอ h23 — ปัดกลับเป็น 0 (วันที่ถูกอยู่แล้ว)
    minute: (Number(part("hour")) % 24) * 60 + Number(part("minute")),
  };
}

/** "14:30" → 870 · "" → null · รูปแบบผิด → NaN (ให้ lib/server เป็นคนปฏิเสธ) */
export function minuteFromTime(text: string): number | null {
  const trimmed = text.trim();

  if (trimmed === "") {
    return null;
  }

  const match = /^(\d{2}):(\d{2})$/.exec(trimmed);

  if (!match) {
    return Number.NaN;
  }

  const hour = Number(match[1]);
  const minute = Number(match[2]);

  return hour < 24 && minute < 60 ? hour * 60 + minute : Number.NaN;
}

/** 870 → "14:30" */
export function timeFromMinute(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}
