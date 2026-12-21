import Link from "next/link";
import { redirect } from "next/navigation";

import { LiveRefresh } from "@/components/live-refresh";
import { formatDateTime } from "@/lib/date-format";
import { countKey } from "@/lib/i18n/translate";
import { formatMoney } from "@/lib/money";
import { canManageShift } from "@/lib/rbac";
import { getT } from "@/lib/server/locale";
import { getCashOutsideShift, getOpenShift, getShiftReport, getStaleOpenShift } from "@/lib/server/shift";
import { getCurrentStaff } from "@/lib/server/staff-session";

import { CloseShiftForm, OpenShiftForm } from "./_components/shift-forms";

/**
 * โมดูล 06 — กะการขาย (บทที่ 15)
 *
 * **จอเดียวสองโหมด** เหมือน `/pos/table/[id]/bill` ของบทที่ 11:
 * ไม่มีกะเปิด → ฟอร์มเปิดกะ · มีกะเปิด → X report สด + ฟอร์มปิดกะ
 * แยกเป็นสอง route แล้วพนักงานจะต้องจำว่าตอนนี้ต้องกดหน้าไหน ซึ่งเป็นสิ่งที่
 * ระบบตอบเองได้จากสถานะในฐาน
 */
export default async function PosShiftPage() {
  const staff = await getCurrentStaff("pos");

  if (!staff || !canManageShift(staff.role)) {
    redirect("/pos/login");
  }

  const { t } = await getT();
  const currency = staff.branch.currency;
  const shift = await getOpenShift(staff.branchId);
  const report = shift ? await getShiftReport(staff.branchId, shift.id) : null;
  const outside = await getCashOutsideShift(staff.branchId);
  const stale = (await getStaleOpenShift(staff.branchId)) !== null;

  // dd/MM/yyyy HH:mm ทั้งจอพนักงาน (2026-12-21 · `lib/date-format.ts`)
  const time = (value: Date) => formatDateTime(value, staff.branch.timezone);

  return (
    <main className="flex min-h-0 flex-1 flex-col overflow-auto p-4 lg:p-8">
      <div className="mb-4 flex items-baseline justify-between gap-4">
        <h1 className="display text-[26px]">{t("pos.shift.title")}</h1>
        <LiveRefresh src="/api/realtime?screen=pos" className="text-[var(--color-accent-700)]" />
      </div>

      {report === null ? (
        <div className="flex max-w-xl flex-col gap-4">
          {outside.count > 0 ? (
            <div className="alert flex flex-col gap-1">
              <p>
                {t("pos.shift.outsideCash", {
                  amount: formatMoney(outside.total, currency),
                  bills: t(countKey("shift.bills", outside.count), { count: outside.count }),
                })}
              </p>
              {outside.firstAt && outside.lastAt ? (
                <p className="kicker">
                  {t("pos.shift.outsideCashRange", {
                    from: time(outside.firstAt),
                    to: time(outside.lastAt),
                  })}
                </p>
              ) : null}
            </div>
          ) : null}

          <OpenShiftForm />
        </div>
      ) : (
        <div className="flex max-w-xl flex-col gap-4">
          {stale ? (
            <p className="alert">{t("pos.shift.staleBanner", { time: time(report.shift.openedAt) })}</p>
          ) : null}
          <div className="panel flex flex-col gap-3 p-6">
            <div className="flex flex-col gap-0.5">
              <p className="kicker">{t("pos.shift.xTitle")}</p>
              <p className="text-[14px] text-[var(--color-neutral-700)]">
                {report.shift.openedByStaff
                  ? t("pos.shift.openedAt", {
                      time: time(report.shift.openedAt),
                      staff: report.shift.openedByStaff.name,
                    })
                  : t("pos.shift.openedAtNoStaff", { time: time(report.shift.openedAt) })}
              </p>
            </div>

            <div className="rule" />

            <dl className="flex flex-col gap-2 text-[15px]">
              <Line
                label={t("shift.field.salesTotal")}
                value={formatMoney(report.salesTotal, currency)}
              />
              <Line
                label={t("shift.field.billCount")}
                value={t(countKey("shift.bills", report.billCount), {
                  count: report.billCount,
                })}
              />
              <Line
                label={t("paymentMethod.CASH")}
                value={formatMoney(report.cashTotal, currency)}
              />
              {/* QR ไม่เข้าลิ้นชัก แต่เจ้าของต้องเห็นเพื่อกระทบยอดกับบัญชีธนาคาร (2026-12-21) · บัตรยังไม่เปิดใช้ = ไม่แสดง */}
              <Line
                label={t("paymentMethod.QR")}
                value={formatMoney(report.byMethod.QR.total, currency)}
              />
              <Line
                label={t("shift.field.openingFloat")}
                value={formatMoney(report.shift.openingFloat, currency)}
              />
              <Line
                label={t("shift.field.expectedCash")}
                value={formatMoney(report.expectedCash, currency)}
                strong
              />
            </dl>
          </div>

          <CloseShiftForm
            shiftId={report.shift.id}
            expectedLabel={formatMoney(report.expectedCash, currency)}
          />
        </div>
      )}

      <Link href="/pos" className="kicker mt-6">
        ‹ {t("pos.shift.back")}
      </Link>
    </main>
  );
}

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className={strong ? "display" : undefined}>{label}</dt>
      <dd className={strong ? "display text-[18px]" : "display"}>{value}</dd>
    </div>
  );
}
