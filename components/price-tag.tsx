import type { Currency } from "@/lib/generated/prisma/enums";
import { formatMoney } from "@/lib/money";

/**
 * ราคาบนเมนู (spec โปรโมชัน 2026-09-29 §6.2-6.3)
 *
 * มีโปร = ~~ราคาเดิม~~ + ราคาโปรตัวหนา + ป้ายชื่อโปร · ไม่มี = ราคาเดียวเหมือนเดิม
 * ไม่มี "use client" — ใช้ได้ทั้ง server component และ client component · ค่ามาจาก `lib/server/menu.ts` เสมอ (ไม่คิดส่วนลดที่นี่)
 */
export function PriceTag({
  price,
  listPrice,
  promotionName,
  currency,
  className = "",
  align = "end",
}: {
  price: number;
  listPrice: number | null;
  promotionName: string | null;
  currency: Currency;
  className?: string;
  /** ชิดขวาในแถวเมนู · ชิดซ้ายในการ์ด/หน้าจาน */
  align?: "start" | "center" | "end";
}) {
  if (listPrice === null) {
    return <span className={className}>{formatMoney(price, currency)}</span>;
  }

  return (
    <span className={`inline-flex flex-col leading-tight ${align === "start" ? "items-start" : align === "center" ? "items-center" : "items-end"}`}>
      <span className="text-[12px] font-normal whitespace-nowrap line-through opacity-60">
        {formatMoney(listPrice, currency)}
      </span>
      <span className={`font-bold whitespace-nowrap ${className}`}>{formatMoney(price, currency)}</span>
      {promotionName ? (
        <span className="mt-0.5 max-w-[160px] truncate rounded-full border border-current px-2 text-[11px] font-bold">
          {promotionName}
        </span>
      ) : null}
    </span>
  );
}
