import type { Metadata } from "next";

import { LocaleSwitcher } from "@/components/locale-switcher";
import { intlLocale } from "@/lib/i18n/locales";
import { formatMoney } from "@/lib/money";
import { paymentMethodKey } from "@/lib/payment-method";
import { getBillStatusView } from "@/lib/server/bill-qr";
import { getT } from "@/lib/server/locale";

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
    <>
      <header className="bg-indigo-700 px-5 pt-6 pb-16 text-white">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2 text-xl font-bold tracking-tight">
            <span aria-hidden className="grid size-8 place-items-center rounded-lg bg-white/15 text-base">
              ◈
            </span>
            DemoPay
          </span>
          <LocaleSwitcher className="text-white" />
        </div>
        <p className="mt-2 inline-block rounded-full bg-amber-300 px-3 py-0.5 text-xs font-semibold text-amber-950">
          {t("demobank.badge")}
        </p>
      </header>

      <main className="-mt-10 flex flex-1 flex-col gap-4 px-4 pb-8">
        {view.state === "invalid" ? (
          <section className="flex flex-col gap-1 rounded-2xl border border-red-200 bg-red-50 p-5 shadow-sm">
            <h1 className="font-semibold text-red-900">{t("billstatus.invalidTitle")}</h1>
            <p className="text-sm text-red-800">{t("billstatus.invalidDetail")}</p>
          </section>
        ) : (
          <section className="flex flex-col gap-4 rounded-2xl bg-white p-5 shadow-sm">
            <div>
              <p className="text-xs text-slate-500">{t("billstatus.title")}</p>
              <p className="text-lg font-semibold text-slate-900">{view.merchant}</p>
              <p className="text-sm text-slate-600">{view.branchName}</p>
            </div>

            {view.state === "paid" ? (
              <div className="flex flex-col items-center gap-2 border-t border-slate-100 pt-4 text-center">
                <span
                  aria-hidden
                  className="grid size-14 place-items-center rounded-full bg-emerald-100 text-3xl text-emerald-700"
                >
                  ✓
                </span>
                <h1 className="text-xl font-bold text-emerald-800">{t("billstatus.paidTitle")}</h1>
                <p className="text-3xl font-bold tabular-nums text-slate-900">{formatMoney(view.amount, view.currency)}</p>
                <dl className="mt-2 grid w-full grid-cols-2 gap-y-1 text-left text-sm">
                  <dt className="text-slate-500">{t("billstatus.method")}</dt>
                  <dd className="text-right text-slate-900">{t(paymentMethodKey(view.method))}</dd>
                  <dt className="text-slate-500">{t("billstatus.paidAt")}</dt>
                  <dd className="text-right tabular-nums text-slate-900">
                    {new Intl.DateTimeFormat(intlLocale(locale), {
                      dateStyle: "medium",
                      timeStyle: "short",
                      timeZone: view.timezone,
                    }).format(view.paidAt)}
                  </dd>
                  {view.receiptNumber ? (
                    <>
                      <dt className="text-slate-500">{t("billstatus.receiptNo")}</dt>
                      <dd className="text-right tabular-nums text-slate-900">{view.receiptNumber}</dd>
                    </>
                  ) : null}
                </dl>
              </div>
            ) : view.state === "unpaid" ? (
              <div className="flex flex-col gap-4 border-t border-slate-100 pt-4">
                <div>
                  <span className="inline-block rounded-full bg-amber-100 px-3 py-0.5 text-xs font-semibold text-amber-900">
                    {t("billstatus.unpaidTitle")}
                  </span>
                  <p className="mt-3 text-xs text-slate-500">{t("demobank.amount")}</p>
                  <p className="text-4xl font-bold tabular-nums text-slate-900">{formatMoney(view.amount, view.currency)}</p>
                  <p className="mt-1 text-xs text-slate-500">{t("billstatus.amountIsCurrent")}</p>
                </div>
                <PayBillButton code={code} label={t("demobank.pay", { amount: formatMoney(view.amount, view.currency) })} />
              </div>
            ) : (
              <div className="border-t border-slate-100 pt-4">
                <h1 className="font-semibold text-slate-900">{t("billstatus.closedTitle")}</h1>
                <p className="text-sm text-slate-600">{t("billstatus.closedDetail")}</p>
              </div>
            )}
          </section>
        )}

        <p className="px-2 text-center text-xs text-slate-500">{t("demobank.notice")}</p>
      </main>
    </>
  );
}
