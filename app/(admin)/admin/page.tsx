import Link from "next/link";
import { redirect } from "next/navigation";

import { LiveRefresh } from "@/components/live-refresh";
import type { PaymentMethod, SalePointKind } from "@/lib/generated/prisma/enums";
import { formatMoney } from "@/lib/money";
import { paymentMethodKey } from "@/lib/payment-method";
import { canAccessScreen, canManageChain, canReadAuditLog, canViewDashboard } from "@/lib/rbac";
import { salePointKey } from "@/lib/sale-point";
import { getDashboard } from "@/lib/server/dashboard";
import { getT, type Translator } from "@/lib/server/locale";
import { getCurrentStaff } from "@/lib/server/staff-session";

/**
 * หลังร้าน — หน้าแรก (spec §1)
 *
 * ── ทำไมเปลี่ยนจาก redirect เป็นหน้าจริง ────────────────────────────────
 * เดิมหน้านี้ redirect ไป /admin/menu พร้อมคอมเมนต์ว่า "หน้ารวมที่มีปุ่มเดียวคือ
 * หน้าที่ทุกคนต้องกดผ่านโดยไม่ได้อะไร" — ตอนนั้นมีโมดูลเดียว **ตอนนี้มีหก**
 * และสิ่งที่หน้านี้ให้ไม่ใช่ลิงก์ (แถบซ้ายทำหน้าที่นั้นอยู่แล้ว) แต่เป็น
 * **ตัวเลขของวันนี้** ซึ่งไม่มีที่ไหนในระบบตอบให้ได้เลย
 *
 * ── ตำแหน่งที่ดูยอดขายไม่ได้ ยังเข้าหน้านี้ได้ แค่ถูกพาไปที่งานของตัวเอง ──
 * พ่อครัวที่เข้ามากด "ของหมด" ต้องไม่เจอหน้าที่เขียนว่า "คุณไม่มีสิทธิ์" —
 * พาไป /admin/menu เหมือนเดิม ซึ่งเป็นหน้าที่เขาตั้งใจจะไปอยู่แล้ว
 *
 * ── ตัวเลขบนหน้านี้เป็นของ "วันของสาขา" ไม่ใช่ของเครื่อง server ──────────
 * ร้านที่ปิดตีสองต้องเห็นยอดของกะเดียวกันทั้งกะ (เหตุผลเดียวกับเลขบิล/เลขคิว)
 */
export default async function AdminHomePage() {
  const i18n = await getT();
  const { t, tc } = i18n;
  const staff = await getCurrentStaff("admin");

  if (!staff || !canAccessScreen(staff.role, "admin")) {
    redirect("/admin/login");
  }

  if (!canViewDashboard(staff.role)) {
    redirect("/admin/menu");
  }

  const result = await getDashboard(staff);

  if (!result.ok) {
    redirect("/admin/menu");
  }

  const { day, currency, sales, now, topItems, sensitiveEvents } = result.data;
  const money = (amount: number) => formatMoney(amount, currency);

  return (
    <main className="flex min-h-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-[var(--color-text)] px-4 py-3 lg:px-6">
        <div className="flex items-baseline gap-3">
          <span className="display text-[19px]">{t("admin.dash.title")}</span>
          <span className="kicker tabular-nums">{day}</span>
        </div>

        {/*
          ต่อท่อ realtime เส้นเดียวกับจอหน้าร้าน — ตัวเลขบนหน้านี้ขยับทุกครั้งที่มี
          บิลปิดหรือครัวกดเปลี่ยนสถานะ ถ้าไม่ต่อ เจ้าของร้านที่เปิดจอนี้ทิ้งไว้
          จะเห็นยอดค้างอยู่ที่เวลาที่เปิดหน้า ซึ่งอันตรายกว่าไม่มีตัวเลขให้ดู
        */}
        <LiveRefresh src="/api/realtime?screen=admin" className="text-[var(--color-accent-700)]" />
      </header>

      <div className="min-h-0 flex-1 overflow-auto p-4 lg:p-6">
        <div className="mx-auto flex w-full max-w-[900px] flex-col gap-5">
          <section className="panel flex flex-col gap-4 p-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="flex flex-col gap-1">
                <span className="kicker">{t("admin.dash.sales")}</span>
                <span className="display text-[38px] leading-none tabular-nums">
                  {money(sales.total)}
                </span>
              </div>

              <div className="flex gap-6">
                <Stat label={t("admin.dash.bills")} value={`${sales.billCount}`} />
                <Stat label={t("admin.dash.avg")} value={money(sales.average)} />
              </div>
            </div>

            <div className="rule" />

            <div className="grid gap-4 sm:grid-cols-2">
              <Breakdown
                i18n={i18n}
                title={t("bill.paymentMethod")}
                rows={sales.byMethod.map((row) => ({
                  label: t(paymentMethodKey(row.method as PaymentMethod)),
                  count: row.count,
                  amount: row.amount,
                }))}
                money={money}
              />
              <Breakdown
                i18n={i18n}
                title={t("admin.dash.channel")}
                rows={sales.byChannel.map((row) => ({
                  label: t(salePointKey(row.kind as SalePointKind)),
                  count: row.count,
                  amount: row.amount,
                }))}
                money={money}
              />
            </div>

            {sales.staffMeal.billCount > 0 ? (
              <p className="kicker">
                {tc("admin.dash.staffMeal", sales.staffMeal.billCount, {
                  amount: money(sales.staffMeal.discountAmount),
                })}
              </p>
            ) : null}
          </section>

          <section className="panel flex flex-col gap-4 p-5">
            <span className="display text-[17px]">{t("admin.dash.now")}</span>

            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Stat
                label={t("admin.dash.openBills")}
                value={`${now.openBills}`}
                hint={`${t(salePointKey("DINE_IN"))} ${now.openDineIn} · ${t(salePointKey("COUNTER"))} ${now.openTakeaway}`}
              />
              <Stat
                label={t("admin.dash.uncollected")}
                value={money(now.openSubtotal)}
                hint={t("admin.dash.uncollectedHint")}
              />
              <Stat
                label={t("admin.dash.kitchenPending")}
                value={`${now.kitchenPending}`}
                hint={t("admin.dash.itemsUnit")}
              />
              <Stat
                label={t("admin.dash.ready")}
                value={`${now.kitchenReady}`}
                hint={t("admin.dash.readyHint")}
              />
            </div>

            {/* ไม่มีเครื่องลูกค้าที่ยินยอมเลย = ไม่แสดง (ไม่ใช่ "0 · 0" ตลอดกาล) */}
            {now.guestDevices.returning + now.guestDevices.fresh > 0 ? (
              <p className="kicker">
                {t("admin.dash.guestDevices", {
                  returning: now.guestDevices.returning,
                  fresh: now.guestDevices.fresh,
                })}
              </p>
            ) : null}

            <div className="flex flex-wrap gap-2">
              <Link href="/pos" className="btn btn-secondary h-10 text-[14px]">
                {t("pos.map.title")}
              </Link>
              <Link href="/pos/counter" className="btn btn-secondary h-10 text-[14px]">
                {t("pos.receipt.takeawayQueue")}
              </Link>
              <Link href="/admin/receipts" className="btn btn-secondary h-10 text-[14px]">
                {t("admin.dash.todayReceipts")}
              </Link>
            </div>
          </section>

          <div className="grid gap-5 lg:grid-cols-2">
            <section className="panel flex flex-col gap-4 p-5">
              <span className="display text-[17px]">{t("admin.dash.topItems")}</span>

              {topItems.length === 0 ? (
                <p className="text-[var(--color-neutral-700)]">{t("admin.dash.noTopItems")}</p>
              ) : (
                <ul className="flex flex-col">
                  {topItems.map((item) => (
                    <li
                      key={item.name}
                      className="flex items-baseline justify-between gap-3 border-b border-[var(--color-divider)] py-2 last:border-b-0"
                    >
                      <span className="min-w-0 truncate">{item.name}</span>
                      <span className="flex shrink-0 items-baseline gap-3">
                        <span className="display text-[16px] tabular-nums">{item.quantity}</span>
                        <span className="kicker tabular-nums">{money(item.amount)}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="panel flex flex-col gap-4 p-5">
              <span className="display text-[17px]">{t("admin.dash.watch")}</span>

              <div className="flex items-baseline gap-3">
                <span className="display text-[38px] leading-none tabular-nums">
                  {sensitiveEvents}
                </span>
                <span className="kicker">{t("admin.dash.watchList")}</span>
              </div>

              {canReadAuditLog(staff.role) ? (
                <Link href="/admin/audit-logs" className="btn btn-secondary h-10 text-[14px]">
                  {t("admin.dash.openAudit")}
                </Link>
              ) : null}

              <p className="kicker">{tc("admin.dash.devices", now.activeStaffSessions)}</p>
            </section>
          </div>

          {/*
            ทางเข้าเดียวของประวัติกะ (บทที่ 15) — ไม่ได้เพิ่มเป็นโมดูลที่เจ็ดในแถบเมนู
            เพราะแถบล่างของจอแคบเหลือช่องละ ~55px แล้ว · คนที่เห็นหน้านี้เป็นชุด
            เดียวกับ `canViewShiftHistory` (OWNER/MANAGER) พอดี และเป็นหน้าที่
            ผู้จัดการเปิดอยู่แล้วทุกเช้า
          */}
          <Link href="/admin/shifts" className="kicker">
            {t("admin.shifts.link")} ›
          </Link>

          {/* ทางเข้าเดียวของรายงานย้อนหลัง — เหตุผลเดียวกับประวัติกะ ไม่เพิ่มโมดูลที่เจ็ด */}
          <Link href="/admin/reports" className="kicker">
            {t("admin.reports.link")} ›
          </Link>

          {/* ทางเข้าหน้าเชน — เหตุผลเดียวกับประวัติกะ/รายงาน: ไม่เพิ่มโมดูลในแถบเมนู */}
          {canManageChain(staff.role) ? (
            <Link href="/admin/chain" className="kicker">
              {t("admin.chain.link")} ›
            </Link>
          ) : null}
        </div>
      </div>
    </main>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="kicker">{label}</span>
      <span className="display text-[22px] tabular-nums">{value}</span>
      {hint ? <span className="kicker">{hint}</span> : null}
    </div>
  );
}

function Breakdown({
  i18n: { t, tc },
  title,
  rows,
  money,
}: {
  /** รับจาก page — component นี้เป็น server component ธรรมดา */
  i18n: Translator;
  title: string;
  rows: { label: string; count: number; amount: number }[];
  money: (amount: number) => string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <span className="kicker">{title}</span>

      {rows.length === 0 ? (
        <span className="text-[var(--color-neutral-700)]">{t("admin.dash.noClosedBills")}</span>
      ) : (
        <ul className="flex flex-col">
          {rows.map((row) => (
            <li
              key={row.label}
              className="flex items-baseline justify-between gap-3 border-b border-[var(--color-divider)] py-1.5 last:border-b-0"
            >
              <span>
                {row.label}
                <span className="kicker"> · {tc("admin.dash.billCount", row.count)}</span>
              </span>
              <span className="tabular-nums">{money(row.amount)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
