import { BrandLogo } from "@/components/brand-logo";
import { formatBp } from "@/lib/bill";
import { intlLocale } from "@/lib/i18n/locales";
import { formatMoney } from "@/lib/money";
import { displayBillNumber } from "@/lib/order-number";
import { salePointDisplayName, salePointFieldLabel, showsInTableMap } from "@/lib/sale-point";
import type { TableBill } from "@/lib/server/billing";
import { getT } from "@/lib/server/locale";

/**
 * "Phiếu tạm tính" — ใบที่พิมพ์ให้ลูกค้า **ก่อนจ่าย** พร้อม QR ธนาคารสาธิต (ผู้ใช้ขอ 2026-11-07)
 *
 * หน้าตาเดียวกับใบเสร็จ (`receipt-document.tsx`: หัวร้าน · ข้อมูลใบ · รายการ · ยอด) เพื่อให้ลูกค้าคุ้นตา
 * แล้วเพิ่ม **QR + ยอดที่ต้องจ่าย** ท้ายใบ — สแกน → หน้าสถานะบิล `/b/<code>` (2026-11-08): ยังไม่จ่าย = ปุ่มไป DemoPay
 * (ยอดปัจจุบัน) · จ่ายแล้ว = "Đã thanh toán" → จอ POS ไปหน้าสรุปเองเมื่อจ่ายผ่าน DemoPay
 * · ไม่ใช่ใบเสร็จ: ไม่มีเลขที่เอกสาร ไม่นับการพิมพ์ · ข้อมูลมาจากบิลสด (ยังไม่มี Payment ให้ snapshot)
 * · มองไม่เห็นบนจอ (`hidden print:flex`) — ขึ้นเฉพาะตอนพิมพ์ (`.receipt-doc` ใน globals.css จัดความกว้าง 80mm)
 */
export async function PreBillDocument({
  detail,
  tenantName,
  staffName,
  qrSvg,
}: {
  detail: TableBill;
  tenantName: string;
  staffName: string;
  qrSvg: string;
}) {
  const { t, locale } = await getT();
  const { table, session, lines, bill, branch } = detail;
  const currency = branch.currency;
  const orderNumbers = [...new Set(lines.map((line) => line.orderNumber))];
  const isDineIn = showsInTableMap(table.kind);

  return (
    <article className="receipt-doc hidden w-full max-w-[302px] flex-col bg-white px-4 py-5 text-black print:flex">
      <header className="flex flex-col items-center gap-1 text-center">
        <BrandLogo className="mb-1 w-[70%]" />
        <span className="display text-[14px] leading-tight">{tenantName}</span>
        <span className="text-[11px] leading-snug">{branch.name}</span>
        {branch.addressLine ? <span className="text-[11px] leading-snug">{branch.addressLine}</span> : null}
        {branch.phone ? <span className="text-[11px] leading-snug">{t("receipt.phone", { phone: branch.phone })}</span> : null}
      </header>

      <div className="my-3 border-t border-dashed border-black" />
      <p className="display text-center text-[13px]">{t("bill.preBillTitle")}</p>
      <div className="my-3 border-t border-dashed border-black" />

      <dl className="flex flex-col gap-1 text-[11px]">
        <Line
          label={t("receipt.date")}
          value={new Intl.DateTimeFormat(intlLocale(locale), {
            timeZone: branch.timezone,
            dateStyle: "medium",
            timeStyle: "medium",
          }).format(new Date())}
        />
        <Line
          label={salePointFieldLabel(table.kind, t)}
          value={isDineIn ? table.name : salePointDisplayName(table, session ?? {}, t)}
        />
        <Line label={t("receipt.staff")} value={staffName} />
        <Line
          label={t("receipt.billNumber")}
          value={displayBillNumber(branch.code, orderNumbers)}
        />
      </dl>

      <div className="my-3 border-t border-dashed border-black" />

      <ul className="flex flex-col gap-2">
        {lines.map((line) => (
          <li key={line.id} className="flex items-start justify-between gap-2 text-[11px]">
            <div className="flex min-w-0 flex-col">
              <span className="display text-[12px] leading-tight">{line.name}</span>
              {line.modifiers.length > 0 ? <span className="leading-snug">{line.modifiers.join(" · ")}</span> : null}
              <span className="tabular-nums">
                {line.quantity} × {formatMoney(line.unitPrice, currency)}
              </span>
            </div>
            <span className="tabular-nums whitespace-nowrap">{formatMoney(line.lineTotal, currency)}</span>
          </li>
        ))}
      </ul>

      <div className="my-3 border-t border-dashed border-black" />

      <dl className="flex flex-col gap-1 text-[11px]">
        <Line label={t("bill.subtotal")} value={formatMoney(bill.subtotal, currency)} />
        {bill.serviceChargeBp > 0 ? (
          <Line
            label={t("bill.serviceCharge", { pct: formatBp(bill.serviceChargeBp) })}
            value={formatMoney(bill.serviceChargeAmount, currency)}
          />
        ) : null}
        {bill.pricesIncludeVat ? null : (
          <Line label={t("bill.vat", { pct: formatBp(bill.vatRateBp) })} value={formatMoney(bill.vatAmount, currency)} />
        )}
      </dl>

      <div className="my-2 border-t border-black" />
      <div className="flex items-baseline justify-between gap-2">
        <span className="display text-[13px]">{t("bill.grandTotal")}</span>
        <span className="display text-[20px] tabular-nums">{formatMoney(bill.grandTotal, currency)}</span>
      </div>
      <div className="my-3 border-t border-dashed border-black" />

      {/* ── QR จ่ายเงิน + ยอดที่ต้องจ่าย ──────────────────────────────────── */}
      <div className="flex flex-col items-center gap-1 text-center">
        <span className="display text-[13px]">{t("bill.preBillScanStatus")}</span>
        <div className="size-[44mm] [&>svg]:size-full" dangerouslySetInnerHTML={{ __html: qrSvg }} />
        <span className="display text-[16px] tabular-nums">{formatMoney(bill.grandTotal, currency)}</span>
        <span className="text-[10px] leading-snug">{t("bill.preBillDemo")}</span>
      </div>
    </article>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <dt className="shrink-0">{label}</dt>
      <dd className="text-right tabular-nums">{value}</dd>
    </div>
  );
}
