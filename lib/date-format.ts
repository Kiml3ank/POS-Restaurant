/**
 * รูปแบบวันที่เดียวของจอพนักงาน: `dd/MM/yyyy HH:mm` (2026-12-21 · เดิมปนกัน 2026-12-21 · 8/11/26 · 10 thg 11, 2026)
 *
 * ประกอบเองจาก `formatToParts` ไม่ใช้ dateStyle — ผลของ dateStyle ขึ้นกับ locale และรุ่น ICU ของเครื่อง
 * ใช้ได้เฉพาะที่ render บน server (client component ห้ามใช้ `Intl` · app/CLAUDE.md)
 * · ใบเสร็จ/ใบก่อนจ่ายที่พิมพ์ยังใช้รูปแบบของตัวเอง (ตั้งใจ — เป็นเอกสารที่ลูกค้าถือกลับ)
 */
function parts(value: Date, timeZone: string, seconds: boolean) {
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    ...(seconds ? { second: "2-digit" as const } : {}),
    hourCycle: "h23",
  });
  const map = Object.fromEntries(formatter.formatToParts(value).map((part) => [part.type, part.value]));
  return map as Record<"day" | "month" | "year" | "hour" | "minute" | "second", string>;
}

export function formatDateTime(value: Date, timeZone: string): string {
  const p = parts(value, timeZone, false);
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}

/** แบบมีวินาที — เฉพาะบันทึกระบบ (AuditLog) ที่ลำดับเหตุการณ์ในนาทีเดียวกันสำคัญ */
export function formatDateTimeSeconds(value: Date, timeZone: string): string {
  const p = parts(value, timeZone, true);
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}:${p.second}`;
}
