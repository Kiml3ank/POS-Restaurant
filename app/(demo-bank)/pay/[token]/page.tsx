import type { Metadata } from "next";

import { LocaleSwitcher } from "@/components/locale-switcher";
import { formatMoney } from "@/lib/money";
import { createBillCode } from "@/lib/server/bill-qr";
import { getDemoPayView } from "@/lib/server/demo-bank";
import { getT } from "@/lib/server/locale";

import { PayButton } from "./pay-button";

export const metadata: Metadata = {
  title: "DemoPay",
  robots: { index: false, follow: false },
};

/**
 * หน้าธนาคารสาธิต — มือถือลูกค้าเปิดจากการสแกน QR บนหน้าคิดเงิน POS (2026-11-07 · `lib/server/demo-bank.ts`)
 *
 * แสดงแค่สิ่งที่หน้าโอนเงินของธนาคารจริงแสดง: ร้าน · ยอด · ปุ่มจ่าย — ไม่มีรายการอาหาร/ข้อมูลพนักงาน
 * ยอดเงิน "ไม่จำกัด" เพราะเป็นบัญชีสมมุติสำหรับสาธิต · ทุกสถานะอ่านจากฐาน (รีเฟรช/กดซ้ำได้ผลเดิม)
 */
export default async function DemoPayPage({ params }: { params: Promise<{ token: string }> }) {
  const { t, locale } = await getT();
  const { token } = await params;
  const view = await getDemoPayView(token);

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
        <section className="rounded-2xl bg-white p-5 shadow-sm">
          <p className="text-xs text-slate-500">{t("demobank.balance")}</p>
          <p className="text-2xl font-bold text-slate-900">∞ {t("demobank.unlimited")}</p>
        </section>

        {!view ? (
          <StatusCard tone="error" title={t("demobank.cantPay")} detail={t("error.demo_pay_not_found")} />
        ) : view.status === "PAID" ? (
          <section className="flex flex-col items-center gap-2 rounded-2xl bg-white p-6 text-center shadow-sm">
            <span aria-hidden className="grid size-14 place-items-center rounded-full bg-emerald-100 text-3xl text-emerald-700">
              ✓
            </span>
            <h1 className="text-xl font-bold text-slate-900">{t("demobank.paidTitle")}</h1>
            <p className="text-3xl font-bold tabular-nums text-slate-900">{formatMoney(view.amount, view.currency)}</p>
            <p className="text-sm text-slate-600">
              {view.merchant} · {view.branchName}
            </p>
            {view.paidAt ? (
              <p className="text-xs text-slate-500 tabular-nums">
                {new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "vi-VN", {
                  dateStyle: "medium",
                  timeStyle: "short",
                  timeZone: view.timezone,
                }).format(view.paidAt)}
              </p>
            ) : null}
            <p className="pt-2 text-sm text-slate-600">{t("demobank.paidDetail")}</p>
            {/* กลับไปดูบิลที่ขึ้น "Đã thanh toán ✓" (2026-12-21 · รีวิวมือถือ: เดิมลูกค้าติดอยู่ที่ "ปิดหน้านี้ได้") */}
            {view.billRef ? (
              <a
                href={`/b/${createBillCode(view.billRef)}`}
                className="mt-3 w-full rounded-xl bg-slate-900 px-4 py-3 text-center font-semibold text-white"
              >
                {t("demobank.viewBill")}
              </a>
            ) : null}
          </section>
        ) : view.expired ? (
          <StatusCard tone="error" title={t("demobank.cantPay")} detail={t("error.demo_pay_expired")} />
        ) : view.billClosed ? (
          <StatusCard tone="error" title={t("demobank.cantPay")} detail={t("error.demo_pay_bill_closed")} />
        ) : (
          <section className="flex flex-col gap-4 rounded-2xl bg-white p-5 shadow-sm">
            <div>
              <p className="text-xs text-slate-500">{t("demobank.payTo")}</p>
              <p className="text-lg font-semibold text-slate-900">{view.merchant}</p>
              <p className="text-sm text-slate-600">{view.branchName}</p>
            </div>
            <div className="border-t border-slate-100 pt-4">
              <p className="text-xs text-slate-500">{t("demobank.amount")}</p>
              <p className="text-4xl font-bold tabular-nums text-slate-900">{formatMoney(view.amount, view.currency)}</p>
            </div>
            <PayButton token={view.token} label={t("demobank.pay", { amount: formatMoney(view.amount, view.currency) })} />
          </section>
        )}

        <p className="px-2 text-center text-xs text-slate-500">{t("demobank.notice")}</p>
      </main>
    </>
  );
}

function StatusCard({ tone, title, detail }: { tone: "error"; title: string; detail: string }) {
  return (
    <section
      className={`flex flex-col gap-1 rounded-2xl p-5 shadow-sm ${tone === "error" ? "border border-red-200 bg-red-50" : ""}`}
    >
      <h1 className="font-semibold text-red-900">{title}</h1>
      <p className="text-sm text-red-800">{detail}</p>
    </section>
  );
}
