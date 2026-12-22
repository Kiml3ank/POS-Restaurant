import type { Metadata } from "next";

import { intlLocale } from "@/lib/i18n/locales";
import { formatMoney } from "@/lib/money";
import { paymentMethodKey } from "@/lib/payment-method";
import { getBillStatusView } from "@/lib/server/bill-qr";
import { getT } from "@/lib/server/locale";

import { DemoPayShell, PaidMark } from "../../_components/demo-pay-shell";
import { PayBillButton } from "./pay-bill-button";

export const metadata: Metadata = {
  title: "DemoPay",
  robots: { index: false, follow: false },
};

/**
 * หน้าสถานะบิล — มือถือเปิดจาก QR บน **ทุกใบที่พิมพ์** (ใบก่อนจ่าย · ใบเสร็จ · 2026-11-08 · `lib/server/bill-qr.ts`)
 *
 * อ่านจากฐานตอนเปิดเสมอ: จ่ายแล้ว = "Đã thanh toán" (ยอด/ช่องทาง/เวลา/เลขใบเสร็จจาก Payment) ·
 * ยังไม่จ่าย = ยอดปัจจุบัน + ปุ่มไป DemoPay · ไม่แสดงรายการอาหาร/ชื่อพนักงาน
 */
export default async function BillStatusPage({ params }: { params: Promise<{ code: string }> }) {
  const { t, locale } = await getT();
  const { code } = await params;
  const view = await getBillStatusView(code);

  return (
    <DemoPayShell>
      {view.state === "invalid" ? (
        <section className="alert">
          <h1 className="display text-[16px]">{t("billstatus.invalidTitle")}</h1>
          <p>{t("billstatus.invalidDetail")}</p>
        </section>
      ) : (
        <section className="panel flex flex-col gap-4 p-5">
          <div>
            <p className="kicker">{t("billstatus.title")}</p>
            <p className="display text-[18px]">{view.merchant}</p>
            <p className="text-[14px] text-[var(--color-muted)]">{view.branchName}</p>
          </div>

          {view.state === "paid" ? (
            <div className="flex flex-col items-center gap-2 border-t border-[var(--color-line)] pt-4 text-center">
              <PaidMark />
              <h1 className="display text-[20px]">{t("billstatus.paidTitle")}</h1>
              <p className="display text-[30px] tabular-nums">{formatMoney(view.amount, view.currency)}</p>
              <dl className="mt-2 grid w-full grid-cols-2 gap-y-1 text-left text-[14px]">
                <dt className="text-[var(--color-muted)]">{t("billstatus.method")}</dt>
                <dd className="text-right">{t(paymentMethodKey(view.method))}</dd>
                <dt className="text-[var(--color-muted)]">{t("billstatus.paidAt")}</dt>
                <dd className="text-right tabular-nums">
                  {new Intl.DateTimeFormat(intlLocale(locale), {
                    dateStyle: "medium",
                    timeStyle: "short",
                    timeZone: view.timezone,
                  }).format(view.paidAt)}
                </dd>
                {view.receiptNumber ? (
                  <>
                    <dt className="text-[var(--color-muted)]">{t("billstatus.receiptNo")}</dt>
                    <dd className="text-right tabular-nums">{view.receiptNumber}</dd>
                  </>
                ) : null}
              </dl>
            </div>
          ) : view.state === "unpaid" ? (
            <div className="flex flex-col gap-4 border-t border-[var(--color-line)] pt-4">
              <div>
                <span className="tag tag-solid">{t("billstatus.unpaidTitle")}</span>
                <p className="kicker mt-3">{t("demobank.amount")}</p>
                <p className="display text-[36px] tabular-nums">{formatMoney(view.amount, view.currency)}</p>
                <p className="kicker mt-1">{t("billstatus.amountIsCurrent")}</p>
              </div>
              <PayBillButton code={code} label={t("demobank.pay", { amount: formatMoney(view.amount, view.currency) })} />
            </div>
          ) : (
            <div className="border-t border-[var(--color-line)] pt-4">
              <h1 className="display text-[16px]">{t("billstatus.closedTitle")}</h1>
              <p className="text-[14px] text-[var(--color-muted)]">{t("billstatus.closedDetail")}</p>
            </div>
          )}
        </section>
      )}
    </DemoPayShell>
  );
}
