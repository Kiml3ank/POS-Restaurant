import type { Metadata } from "next";

import { ReceiptDocument } from "@/components/receipt-document";
import { intlLocale } from "@/lib/i18n/locales";
import { formatMoney } from "@/lib/money";
import { receiptQrSvg } from "@/lib/server/bill-qr";
import { getDemoPayReceipt, getDemoPayView } from "@/lib/server/demo-bank";
import { getT } from "@/lib/server/locale";
import { appOrigin } from "@/lib/server/request-origin";

import { DemoPayShell, PaidMark } from "../../_components/demo-pay-shell";
import { DownloadBillButton } from "./download-bill-button";
import { PayButton } from "./pay-button";

export const metadata: Metadata = {
  title: "DemoPay",
  robots: { index: false, follow: false },
};

/**
 * หน้าธนาคารสาธิต — มือถือลูกค้าเปิดจากการสแกน QR บนหน้าคิดเงิน POS (2026-11-07 · `lib/server/demo-bank.ts`)
 *
 * ก่อนจ่ายแสดงแค่สิ่งที่หน้าโอนเงินของธนาคารจริงแสดง: ร้าน · ยอด · ปุ่มจ่าย — ไม่มีรายการอาหาร/ข้อมูลพนักงาน
 * **จ่ายแล้ว** แสดงใบเสร็จเต็มใบ + ปุ่มดาวน์โหลดเป็นรูป (ผู้ใช้ขอ 2026-12-22) — คนที่จ่ายคือเจ้าของใบ
 * ยอดเงิน "ไม่จำกัด" เพราะเป็นบัญชีสมมุติสำหรับสาธิต · ทุกสถานะอ่านจากฐาน (รีเฟรช/กดซ้ำได้ผลเดิม)
 */
export default async function DemoPayPage({ params }: { params: Promise<{ token: string }> }) {
  const { t, locale } = await getT();
  const { token } = await params;
  const view = await getDemoPayView(token);
  const receipt = view?.status === "PAID" ? await getDemoPayReceipt(token) : null;
  const statusQrSvg = receipt?.payment.paidByStaffId
    ? await receiptQrSvg(await appOrigin(), receipt.receipt.id, receipt.receipt.branchId, receipt.payment.paidByStaffId)
    : null;

  return (
    <DemoPayShell>
      <section className="panel flex items-baseline justify-between gap-3 px-5 py-4">
        <span className="kicker">{t("demobank.balance")}</span>
        <span className="display text-[17px]">∞ {t("demobank.unlimited")}</span>
      </section>

      {!view ? (
        <ErrorCard title={t("demobank.cantPay")} detail={t("error.demo_pay_not_found")} />
      ) : view.status === "PAID" ? (
        <>
          <section className="panel flex flex-col items-center gap-2 p-6 text-center">
            <PaidMark />
            <h1 className="display text-[20px]">{t("demobank.paidTitle")}</h1>
            <p className="display text-[30px] tabular-nums">{formatMoney(view.amount, view.currency)}</p>
            <p className="text-[14px]">
              {view.merchant} · {view.branchName}
            </p>
            {view.paidAt ? (
              <p className="kicker tabular-nums">
                {new Intl.DateTimeFormat(intlLocale(locale), {
                  dateStyle: "medium",
                  timeStyle: "short",
                  timeZone: view.timezone,
                }).format(view.paidAt)}
              </p>
            ) : null}
            <p className="text-[14px] text-[var(--color-muted)]">{t("demobank.paidDetail")}</p>
            {receipt ? <DownloadBillButton fileName={`LAORUM-${receipt.receipt.number}.png`} /> : null}
          </section>

          {/* ใบเดียวกับที่ร้านพิมพ์ — ปุ่มดาวน์โหลดวาดใบนี้เป็นรูป */}
          {receipt ? (
            <div className="panel overflow-hidden" style={{ background: "#fff" }}>
              <ReceiptDocument detail={receipt} statusQrSvg={statusQrSvg} />
            </div>
          ) : null}
        </>
      ) : view.expired ? (
        <ErrorCard title={t("demobank.cantPay")} detail={t("error.demo_pay_expired")} />
      ) : view.billClosed ? (
        <ErrorCard title={t("demobank.cantPay")} detail={t("error.demo_pay_bill_closed")} />
      ) : (
        <section className="panel flex flex-col gap-4 p-5">
          <div>
            <p className="kicker">{t("demobank.payTo")}</p>
            <p className="display text-[18px]">{view.merchant}</p>
            <p className="text-[14px] text-[var(--color-muted)]">{view.branchName}</p>
          </div>
          <div className="border-t border-[var(--color-line)] pt-4">
            <p className="kicker">{t("demobank.amount")}</p>
            <p className="display text-[36px] tabular-nums">{formatMoney(view.amount, view.currency)}</p>
          </div>
          <PayButton token={view.token} label={t("demobank.pay", { amount: formatMoney(view.amount, view.currency) })} />
        </section>
      )}
    </DemoPayShell>
  );
}

function ErrorCard({ title, detail }: { title: string; detail: string }) {
  return (
    <section className="alert">
      <h1 className="display text-[16px]">{title}</h1>
      <p>{detail}</p>
    </section>
  );
}
