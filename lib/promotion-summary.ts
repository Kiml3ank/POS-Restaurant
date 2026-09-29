import { ALL_WEEKDAYS, timeFromMinute, WEEKDAY_ORDER, weekdayBit, type WeekdayCode } from "@/lib/branch-clock";
import type { Currency } from "@/lib/generated/prisma/enums";
import type { MessageParams } from "@/lib/i18n/translate";
import type { MessageKey } from "@/lib/i18n/vi";
import { formatMoney } from "@/lib/money";
import { bpToPercentText } from "@/lib/percent";

/**
 * ข้อความสรุปโปรหนึ่งบรรทัดในหลังร้าน: "−20% · Đồ uống · T2, T3 · 14:00–17:00 · mọi nhà hàng"
 * ประกอบจากคีย์เท่านั้น (ห้ามเขียนภาษาในไฟล์นี้) · ไม่มี server-only (ใช้ได้ทั้งสองฝั่ง)
 */

const DAY_KEY: Record<WeekdayCode, MessageKey> = {
  mon: "admin.promo.day.mon",
  tue: "admin.promo.day.tue",
  wed: "admin.promo.day.wed",
  thu: "admin.promo.day.thu",
  fri: "admin.promo.day.fri",
  sat: "admin.promo.day.sat",
  sun: "admin.promo.day.sun",
};

export function weekdayLabelKey(code: WeekdayCode): MessageKey {
  return DAY_KEY[code];
}

/** "−20%" หรือ "−7.000 ₫" — ค่าของโปรในสกุลของเมนูเชน */
export function promotionValueText(kind: "PERCENT" | "AMOUNT", value: number, currency: Currency): string {
  return kind === "PERCENT" ? `−${bpToPercentText(value)}%` : `−${formatMoney(value, currency)}`;
}

export function promotionSummary(
  row: {
    kind: "PERCENT" | "AMOUNT";
    value: number;
    weekdays: number;
    startMinute: number | null;
    endMinute: number | null;
    targetNames: string[];
    branchNames: string[];
  },
  t: (key: MessageKey, params?: MessageParams) => string,
  currency: Currency,
): string {
  const days =
    row.weekdays === ALL_WEEKDAYS
      ? t("admin.promo.everyDay")
      : WEEKDAY_ORDER.filter((code) => (row.weekdays & weekdayBit(code)) !== 0)
          .map((code) => t(DAY_KEY[code]))
          .join(", ");
  const time =
    row.startMinute !== null && row.endMinute !== null
      ? `${timeFromMinute(row.startMinute)}–${timeFromMinute(row.endMinute)}`
      : t("admin.promo.allDay");
  const where = row.branchNames.length === 0 ? t("admin.promo.allBranches") : row.branchNames.join(", ");

  return [promotionValueText(row.kind, row.value, currency), row.targetNames.join(", "), days, time, where].join(" · ");
}
