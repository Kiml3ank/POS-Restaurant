import Link from "next/link";
import { redirect } from "next/navigation";

import { Elapsed } from "@/components/elapsed";
import { LiveRefresh } from "@/components/live-refresh";
import { formatMoney } from "@/lib/money";
import { canAccessScreen } from "@/lib/rbac";
import { salePointKey } from "@/lib/sale-point";
import { getT } from "@/lib/server/locale";
import { staffLineNames, type LineNameLookup } from "@/lib/server/menu-i18n-lines";
import {
  getOpenSalePointSessions,
  getSalePoints,
  type SalePointQueueEntry,
} from "@/lib/server/pos";
import { getCurrentStaff } from "@/lib/server/staff-session";

import { OpenSalePointForm, RemoveEmptyBillForm } from "../_components/table-actions";

/**
 * แถบคิวซื้อกลับ — ทางเข้าเดียวของบิลที่ไม่ได้อยู่บนโต๊ะ
 *
 * ── ทำไมต้องมีหน้านี้ ────────────────────────────────────────────────────
 * จุดขายที่ไม่ใช่โต๊ะนั่งถูกกรองออกจากผังโต๊ะโดยตั้งใจ (ผังโต๊ะตอบคำถาม
 * "โต๊ะไหนว่าง" ซึ่งเคาน์เตอร์ตอบไม่ได้) ถ้าไม่มีหน้านี้ **บิลซื้อกลับที่เปิดค้างอยู่
 * จะมองไม่เห็นจากหน้าจอไหนเลย** — ของถูกทำเสร็จวางรออยู่ แต่ไม่มีใครรู้ว่ามีบิลค้าง
 *
 * เรียงตามเลขคิว = ลำดับที่ลูกค้ามาถึงจริง ไม่ใช่เรียงตามเวลาที่เปิดล่าสุด
 * (คนที่รอนานที่สุดต้องอยู่บนสุดเสมอ เพราะเป็นคนที่กำลังจะถามว่า "ของผมถึงไหนแล้ว")
 *
 * ── ขัดเกลา 2026-12-21 ──────────────────────────────────────────────────
 * ปุ่มเปิดบิลทึบขวาบน (เดิมเป็นการ์ดใหญ่ที่ปุ่ม `.btn-accent` ไม่มีสไตล์ ขึ้นเป็นตัวหนังสือเปล่า) ·
 * แถบ "พร้อมรับ" เลขคิวใหญ่ · การ์ดมีป้ายสถานะ + นาทีที่รอ + สองจานแรก · บิลว่างจาง + ปุ่ม ×
 */
export default async function PosCounterQueuePage() {
  const { t, locale } = await getT();
  const staff = await getCurrentStaff("pos");

  if (!staff || !canAccessScreen(staff.role, "pos")) {
    redirect("/pos/login");
  }

  const currency = staff.branch.currency;
  const [queue, salePoints] = await Promise.all([
    getOpenSalePointSessions(staff.branchId),
    getSalePoints(staff.branchId),
  ]);
  // ชื่อจานตามภาษาจอ (ทาง ก) — การ์ดแสดงแค่ชื่อจาน ไม่แสดงตัวเลือก จึงส่งรายการตัวเลือกว่าง
  const names = await staffLineNames(
    staff.branch.tenantId,
    queue.flatMap((entry) => entry.itemLines.map((line) => ({ menuItemId: line.menuItemId, modifierIds: [] }))),
    locale,
  );

  const ready = queue.filter((entry) => entry.readyItems > 0);
  // บิลว่างไม่นับ — "มีกี่บิลที่ต้องดูแล" ไม่ใช่ "มีกี่ใบที่เปิดค้าง"
  const active = queue.filter((entry) => !entry.isEmpty);
  const unpaid = active.reduce((sum, entry) => sum + entry.runningTotal, 0);

  return (
    <main className="flex min-h-0 flex-1 flex-col gap-5 overflow-auto p-4 lg:gap-6 lg:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-2">
          <h1 className="display text-[24px] lg:text-[32px]">{t(salePointKey("COUNTER"))}</h1>
          <p className="text-sm text-[var(--color-neutral-700)]">{t("pos.counter.helper")}</p>
        </div>

        {/* ปุ่มเปิดบิลใหม่ขวาบน — สิ่งที่แคชเชียร์กดบ่อยที่สุดในหน้านี้ */}
        {salePoints.length === 0 ? (
          <p className="alert">{t("pos.counter.noSalePoints")}</p>
        ) : (
          <div className="flex flex-wrap gap-3">
            {salePoints.map((point) => (
              <OpenSalePointForm
                key={point.id}
                tableId={point.id}
                label={
                  salePoints.length === 1
                    ? t("pos.map.takeawayNew")
                    : t("pos.counter.openAt", { name: point.name })
                }
              />
            ))}
          </div>
        )}
      </div>

      <div className="flex flex-none flex-wrap items-end gap-6 lg:gap-10">
        <div className="flex flex-col gap-1">
          <span className="kicker">{t("pos.counter.activeBills")}</span>
          <span className="display text-[22px] tabular-nums">{active.length}</span>
        </div>
        <div className="flex flex-col gap-1">
          <span className="kicker">{t("pos.counter.unpaidTotal")}</span>
          <span className="display text-[22px] tabular-nums">{formatMoney(unpaid, currency)}</span>
        </div>
        {/* รับ event เดียวกับผังโต๊ะและจอครัว — ครัวกด "เสร็จแล้ว" แล้วคิวตรงนี้ต้องขึ้นเอง (บทที่ 8) */}
        <div className="ml-auto">
          <LiveRefresh src="/api/realtime?screen=pos" className="text-[var(--color-accent-700)]" />
        </div>
      </div>

      {/* แถบ "พร้อมรับ" — เลขคิวใหญ่ไว้เรียกลูกค้า · โผล่เฉพาะตอนมีของพร้อม */}
      {ready.length > 0 ? (
        <section className="panel flex flex-none flex-col gap-3 p-4 lg:p-5">
          <span className="kicker kicker-accent">{t("pos.counter.readyStrip")}</span>
          <div className="flex flex-wrap gap-3">
            {ready.map((entry) => (
              <Link
                key={entry.id}
                href={`/pos/counter/${entry.id}`}
                className="display flex h-14 min-w-20 items-center justify-center rounded-full bg-[var(--color-accent)] px-5 text-[26px] text-white tabular-nums transition-colors hover:bg-[var(--color-accent-600)]"
              >
                #{entry.queueNumber ?? "—"}
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {queue.length === 0 ? (
        <p className="panel p-6 text-[var(--color-neutral-700)]">{t("pos.counter.empty")}</p>
      ) : (
        <ul className="ink-grid ink-grid-sparse grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {queue.map((entry) => (
            <li key={entry.id}>
              <QueueCard entry={entry} currency={currency} names={names} />
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

type QueueStatus = "empty" | "ready" | "preparing" | "ordering" | "waitingPay";

/** สถานะของบิลบนการ์ด — ลำดับคือความเร่ง: ของพร้อมก่อน แล้วค่อยกำลังทำ */
function queueStatus(entry: SalePointQueueEntry): QueueStatus {
  if (entry.isEmpty) return "empty";
  if (entry.readyItems > 0) return "ready";
  if (entry.pendingItems > 0) return "preparing";
  if (entry.sentOrderCount === 0) return "ordering";
  return "waitingPay";
}

/** จานที่แสดงบนการ์ด — ที่เหลือรวมเป็น "+N" */
const PREVIEW_LINES = 2;

/**
 * การ์ดหนึ่งใบ = บิลซื้อกลับหนึ่งใบ
 *
 * ใบที่ "ของพร้อมแต่ลูกค้ายังไม่ได้รับ" ได้พื้นถ่านทึบ ที่เหลือเป็นกระดาษเปล่า (monochrome — ไม่มีสีที่สอง)
 * · บิลว่างจางลงและมีปุ่ม × แทนปุ่มคิดเงิน
 */
async function QueueCard({
  entry,
  currency,
  names,
}: {
  entry: SalePointQueueEntry;
  currency: Parameters<typeof formatMoney>[1];
  names: LineNameLookup;
}) {
  const { t } = await getT();
  const status = queueStatus(entry);
  const ready = status === "ready";
  const empty = status === "empty";
  const preview = entry.itemLines.slice(0, PREVIEW_LINES);
  const moreCount = entry.itemLines.slice(PREVIEW_LINES).reduce((sum, line) => sum + line.quantity, 0);
  const muted = ready ? "text-white/80" : "text-[var(--color-neutral-700)]";

  return (
    <div
      className={`flex h-full flex-col transition-colors ${
        ready
          ? "bg-[var(--color-accent)] text-white hover:bg-[var(--color-accent-600)]"
          : empty
            ? "bg-[var(--color-bg)] opacity-70 hover:opacity-100"
            : "bg-[var(--color-bg)] hover:bg-[var(--color-accent-100)]"
      }`}
    >
      <div className="flex items-start gap-2 p-[18px] pb-0">
        <Link href={`/pos/counter/${entry.id}`} className="flex min-w-0 flex-1 items-start justify-between gap-2">
          <span className="display text-[34px] leading-none tabular-nums">
            {entry.queueNumber ? `#${entry.queueNumber}` : "—"}
          </span>
          <span className={ready ? "tag tag-solid" : "tag tag-neutral"}>{t(`pos.counter.status.${status}`)}</span>
        </Link>
        {/* ปุ่ม × อยู่นอกลิงก์การ์ด (ห้ามซ้อนฟอร์มใน <a>) */}
        {empty ? <RemoveEmptyBillForm sessionId={entry.id} /> : null}
      </div>

      <Link
        href={`/pos/counter/${entry.id}`}
        className="flex min-h-[132px] flex-1 flex-col justify-between gap-3 p-[18px]"
      >
        <div className="flex flex-col gap-1">
          {entry.customerName ? <span className="truncate text-[15px] font-bold">{entry.customerName}</span> : null}
          {/* บิลว่าง: ป้ายสถานะบอกแล้ว ไม่เขียนซ้ำในตัวการ์ด */}
          {empty ? null : (
            <ul className={`flex flex-col text-sm ${muted}`}>
              {preview.map((line) => (
                <li key={line.menuItemId} className="truncate">
                  {line.quantity} × {names.item(line.menuItemId, line.name)}
                </li>
              ))}
              {moreCount > 0 ? <li>{t("pos.counter.moreItems", { count: moreCount })}</li> : null}
            </ul>
          )}
        </div>

        <span className="flex items-baseline justify-between gap-2">
          <span className={`kicker ${muted}`}>
            <Elapsed
              since={entry.openedAt.getTime()}
              initialMinutes={entry.waitedMinutes}
              lateAfterMinutes={null}
              format="long"
            />
          </span>
          <span className="display text-[20px] whitespace-nowrap tabular-nums">
            {formatMoney(entry.runningTotal, currency)}
          </span>
        </span>
      </Link>

      {/*
        ทางลัดไปหน้าคิดเงิน — โผล่เฉพาะบิลที่ส่งครัวแล้ว (เงื่อนไขเดียวกับปุ่มในจอสั่ง — ไม่พาไปหน้าบิลเปล่า)
        · เป็นลิงก์พี่น้องของลิงก์การ์ด ไม่ซ้อนใน <a> เดียวกัน
      */}
      {entry.sentOrderCount > 0 ? (
        <div className="px-[18px] pb-[18px]">
          <Link href={`/pos/counter/${entry.id}/bill`} className="btn btn-secondary btn-block whitespace-nowrap">
            {t("pos.tab.checkout")}
          </Link>
        </div>
      ) : null}
    </div>
  );
}
