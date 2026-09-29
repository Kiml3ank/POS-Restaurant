import type { Currency } from "@/lib/generated/prisma/enums";
import { formatMoneyDelta } from "@/lib/money";

/**
 * "Happy hour -7.000 ₫" ใต้บรรทัดตะกร้า/บิล/ใบเสร็จ (spec โปรโมชัน §6)
 * อ่านจาก snapshot ของบรรทัดเสมอ (`promotionNameSnapshot` · `unitDiscount × quantity`) — แก้/ลบโปรทีหลังไม่ขยับ
 */
export function PromoLineNote({
  name,
  amount,
  currency,
  className = "",
}: {
  name: string | null;
  amount: number;
  currency: Currency;
  className?: string;
}) {
  if (amount <= 0) {
    return null;
  }

  return (
    <span className={`block text-[12px] ${className}`}>
      {name ? `${name} ` : ""}
      {formatMoneyDelta(-amount, currency)}
    </span>
  );
}
