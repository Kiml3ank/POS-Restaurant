import Link from "next/link";
import { ViewTransition } from "react";

import { TABLE_MORPH } from "@/lib/table-morph";
import { redirect } from "next/navigation";

import { Elapsed } from "@/components/elapsed";
import { LiveRefresh } from "@/components/live-refresh";
import type { Currency } from "@/lib/generated/prisma/enums";
import { formatDateTime } from "@/lib/date-format";
import { formatMoney } from "@/lib/money";
import { canAccessScreen, canManageShift } from "@/lib/rbac";
import { salePointKey } from "@/lib/sale-point";
import { matchesTableMapFilter, parseTableMapFilter, type TableMapFilter } from "@/lib/table-map-filter";
import { getT, type Translator } from "@/lib/server/locale";
import {
  getOpenSalePointSessions,
  getPosTables,
  type PosTableSummary,
} from "@/lib/server/pos";
import { getOpenShift, getStaleOpenShift } from "@/lib/server/shift";
import { getCurrentStaff } from "@/lib/server/staff-session";

import { TableShape, type TableTone } from "./_components/table-shape";

/**
 * ผังโต๊ะ — หน้าแรกของเครื่องพนักงาน (บทที่ 9)
 *
 * สิ่งที่พนักงานต้องอ่านออกภายในหนึ่งวินาทีจากระยะสองเมตร:
 *   1. โต๊ะไหนว่าง (กดเปิดได้เลย)
 *   2. โต๊ะไหนมีของ "พร้อมเสิร์ฟ" ค้างอยู่ (ต้องรีบไปยก)
 *   3. โต๊ะไหนยอดเท่าไหร่แล้ว (เตรียมคิดเงิน)
 *
 * design มีสี accent สีเดียว จึงสื่อสถานะด้วย **ลำดับความเข้ม** ไม่ใช่สีหลายสี:
 * โต๊ะที่ต้องรีบไปเป็นถ่านทึบ · โต๊ะที่มีลูกค้าเป็นเทา เก้าอี้ทึบ · โต๊ะว่างเป็นเส้นโครง —
 * ตาจับ "ตัวที่ต่างจากพวก" ได้เร็วกว่าจับเฉดสี
 *
 * แต่ละโต๊ะวาดเป็นรูปโต๊ะจริง (หน้าโต๊ะ + เก้าอี้ตามจำนวนที่นั่ง · 2026-10-03) เรียงตาม `sortOrder`
 * **ยังไม่ใช่ผังตามตำแหน่งจริงในร้าน** — `SalePoint` ไม่มีพิกัด
 */
export default async function PosTableMapPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const i18n = await getT();
  const { t, tc } = i18n;
  const staff = await getCurrentStaff("pos");

  if (!staff || !canAccessScreen(staff.role, "pos")) {
    redirect("/pos/login");
  }

  const currency = staff.branch.currency;
  const [tables, takeawayQueue, openShiftRow, staleShift, query] = await Promise.all([
    getPosTables(staff.branchId),
    getOpenSalePointSessions(staff.branchId),
    getOpenShift(staff.branchId),
    getStaleOpenShift(staff.branchId),
    searchParams,
  ]);
  const takeawayReady = takeawayQueue.filter((entry) => entry.readyItems > 0).length;
  const needAttention = tables.filter((table) => table.readyItems > 0).length;
  const billRequests = tables.filter((table) => table.billRequestedAt !== null).length;
  const emptyTables = tables.filter((table) => table.session === null).length;

  /**
   * ชิปสถานะกดกรองผังได้ (2026-12-21) — ตัวกรองอยู่ใน URL (`lib/table-map-filter.ts`)
   * ชิปที่เป็น 0 ซ่อน ยกเว้นตัวที่เลือกอยู่ (ไม่งั้นกดกรองแล้ว SSE refresh จนเหลือ 0 = ชิปหาย กดล้างไม่ได้)
   */
  const filter = parseTableMapFilter(query.filter);
  const visibleTables = tables.filter((table) => matchesTableMapFilter(table, filter));
  const chips: { key: TableMapFilter; count: number; label: string }[] = [
    { key: "ready", count: needAttention, label: tc("pos.map.waiting", needAttention) },
    { key: "bill", count: billRequests, label: tc("pos.map.billRequests", billRequests) },
    { key: "empty", count: emptyTables, label: tc("pos.map.emptyTables", emptyTables) },
  ];
  const shownChips = chips.filter((chip) => chip.count > 0 || chip.key === filter);

  return (
    <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto p-4 lg:gap-5 lg:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* หัวเรื่องย่อลง (2026-12-21 · เดิม 28/40) — ผังโต๊ะคือเนื้อหา ไม่ใช่หัวเรื่อง */}
        <h1 className="display text-[24px] lg:text-[32px]">{t("pos.map.title")}</h1>

        <div className="flex flex-wrap items-center gap-3 lg:gap-4">
          {/*
            ซื้อกลับเป็นปุ่มเล็กข้างหัวเรื่อง (2026-12-21 · เดิมแถบเต็มความกว้าง) — ยังเป็นทางเข้าเดียวของบิลที่ไม่ได้อยู่บนโต๊ะ
            (จุดขายที่ไม่ใช่โต๊ะนั่งถูกกรองออกจากผังโดยตั้งใจ) จึงต้องบอกจำนวนบิลเปิด/ของพร้อมบนปุ่มเสมอ
            ทึบเมื่อมีของพร้อม — ลูกค้าซื้อกลับยืนรออยู่หน้าร้านจริง ๆ
          */}
          <Link
            href="/pos/counter"
            className={`btn whitespace-nowrap ${takeawayReady > 0 ? "btn-primary" : "btn-secondary"}`}
          >
            <span>{t(salePointKey("COUNTER"))}</span>
            {takeawayReady > 0 ? (
              <span className="font-semibold opacity-80">· {tc("pos.map.takeawayReady", takeawayReady)}</span>
            ) : takeawayQueue.length > 0 ? (
              <span className="font-semibold opacity-70">· {tc("pos.map.takeawayOpen", takeawayQueue.length)}</span>
            ) : null}
            <span aria-hidden>›</span>
          </Link>

          {/*
            ผังโต๊ะรับ event เดียวกับจอครัว (บทที่ 8) — โต๊ะที่ลูกค้าเพิ่งสแกน QR เปิดเอง
            และป้าย "พร้อมเสิร์ฟ" ที่ครัวเพิ่งกด จะขึ้นเองโดยพนักงานไม่ต้องกดโหลดใหม่
          */}
          <LiveRefresh src="/api/realtime?screen=pos" className="text-[var(--color-accent-700)]" />
        </div>
      </div>

      {/*
        แถบ "ยังไม่ได้เปิดกะ" (บทที่ 15) — **ห้ามขวางการขาย** เป็นแถบข้อความ ไม่ใช่ modal
        อยู่ในโซนที่เลื่อนได้ ไม่ใช่หัวจอ (บทเรียนจากบั๊ก "รวมทั้งสิ้นหายจากจอ")
      */}
      {openShiftRow === null && canManageShift(staff.role) ? (
        <Link href="/pos/shift" className="alert flex items-baseline justify-between gap-4">
          <span>{t("pos.shift.bannerNoShift")}</span>
          <span className="kicker whitespace-nowrap">{t("pos.shift.bannerAction")} ›</span>
        </Link>
      ) : null}

      {/* กะเปิดค้างเกิน 16 ชม. (2026-12-21) — เตือนทุกตำแหน่ง แต่ลิงก์เฉพาะคนที่ปิดกะได้ · ไม่ขวางการขาย */}
      {staleShift ? (
        canManageShift(staff.role) ? (
          <Link href="/pos/shift" className="alert flex flex-none flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <span>{t("pos.shift.staleBanner", { time: formatDateTime(staleShift.openedAt, staff.branch.timezone) })}</span>
            <span className="kicker whitespace-nowrap">{t("pos.shift.staleAction")} ›</span>
          </Link>
        ) : (
          <p className="alert flex-none">
            {t("pos.shift.staleBanner", { time: formatDateTime(staleShift.openedAt, staff.branch.timezone) })}
          </p>
        )
      ) : null}

      {/* แถวชิปสถานะ — `.ink-row` ห้ามคู่กับ utility ซ่อน/แสดง (specificity) · เลื่อนแนวนอนได้บนจอแคบ
          ไม่มีชิปเลย = ข้อความธรรมดานอกแถว (ลูกของ `.ink-row` ได้กรอบ pill บังคับ ล้างด้วย utility ไม่ได้) */}
      {shownChips.length === 0 ? (
        <p className="kicker kicker-accent">{t("pos.map.nothingWaiting")}</p>
      ) : (
        <nav aria-label={t("pos.map.filterAria")} className="ink-row flex-none overflow-x-auto pb-1 [scrollbar-width:none]">
          {shownChips.map((chip) => {
            const active = chip.key === filter;

            return (
              <Link
                key={chip.key}
                // กดตัวที่เลือกอยู่ซ้ำ = ล้างตัวกรอง
                href={active ? "/pos" : `/pos?filter=${chip.key}`}
                aria-current={active ? "true" : undefined}
                className={`flex min-h-[44px] flex-none items-center gap-2 whitespace-nowrap px-4 text-[14px] font-bold ${
                  active ? "is-active" : "hover:bg-[var(--color-accent-100)]"
                }`}
              >
                {/* จุดทึบเฉพาะกลุ่มที่ต้องรีบ (พร้อมเสิร์ฟ · เรียกเช็คบิล) — โต๊ะว่างเป็นข้อมูล ไม่ใช่งาน */}
                {chip.key !== "empty" ? <span aria-hidden className="size-2 flex-none rounded-full bg-current" /> : null}
                <span className="tabular-nums">{chip.label}</span>
              </Link>
            );
          })}
        </nav>
      )}

      {tables.length === 0 ? (
        <p className="text-[var(--color-neutral-700)]">{t("pos.map.noTables")}</p>
      ) : visibleTables.length === 0 ? (
        <p className="flex flex-wrap items-baseline gap-3 text-[var(--color-neutral-700)]">
          <span>{t("pos.map.filterNone")}</span>
          <Link href="/pos" className="font-bold text-[var(--color-text)] underline underline-offset-4">
            {t("pos.map.filterClear")}
          </Link>
        </p>
      ) : (
        // ไม่ใช้ `.ink-grid` — โต๊ะวางบน "พื้นร้าน" ตรง ๆ ไม่มีการ์ดครอบ (การ์ดสี่เหลี่ยมครอบโต๊ะกลมทำให้อ่านรูปโต๊ะไม่ออก)
        // gap-y เผื่อป้ายมุมที่ล้นขอบหน้าโต๊ะขึ้นไป
        <ul className="grid grid-cols-2 gap-x-3 gap-y-8 pt-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
          {visibleTables.map((table) => (
            <li key={table.id}>
              <TableCard table={table} currency={currency} i18n={i18n} />
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

/**
 * โต๊ะหนึ่งตัวบนผัง — รูปโต๊ะ (`TableShape`) + บรรทัดสถานะใต้โต๊ะ
 *
 * บนหน้าโต๊ะมีแค่ชื่อกับยอดสะสม (สองอย่างที่ต้องอ่านออกจากไกล) · ของที่เหลืออยู่ใต้โต๊ะ
 * ทั้งก้อนเป็นลิงก์ใบเดียว — ไม่มีปุ่มปลอมท้ายการ์ดแล้ว (รูปโต๊ะบอกเองว่ากดได้)
 */

function TableCard({
  table,
  currency,
  i18n: { t, tc },
}: {
  table: PosTableSummary;
  currency: Currency;
  /** รับจาก page — การ์ดเป็น server component ธรรมดา เรียก getT() ซ้ำทุกใบไม่คุ้ม */
  i18n: Translator;
}) {
  const isOpen = table.session !== null;
  // ลูกค้ากด "Gọi thanh toán" จากมือถือ — เร่งพอ ๆ กับของพร้อมเสิร์ฟ (ลูกค้ารออยู่ที่โต๊ะ)
  const billRequested = table.billRequestedAt !== null;
  const needsAttention = table.readyItems > 0 || billRequested;

  const tone: TableTone = needsAttention ? "alert" : isOpen ? "busy" : "free";

  // ป้ายเร่งมุมบนขวา — เรียกเช็คบิลมาก่อน (ลูกค้ารออยู่ที่โต๊ะ) · ป้ายเดียวพอ ข้อมูลอีกตัวอยู่ใต้โต๊ะ
  const badge = billRequested
    ? t("pos.card.billRequested")
    : table.readyItems > 0
      ? t("pos.card.ready", { count: table.readyItems })
      : // เปิดค้างเกิน 3 ชม. (2026-12-21) — ลำดับสุดท้าย: ของพร้อม/เรียกเช็คบิลเร่งกว่า
        table.openedLong
        ? t("pos.card.openLong")
        : null;
  // เปิดโต๊ะแล้วแต่ยังไม่มีอะไรเลย ≠ "เสิร์ฟครบรอจ่าย" (เดิมโต๊ะ 0 đ ขึ้นว่ารอคิดเงิน)
  const nothingOrdered = isOpen && table.sentOrderCount === 0 && table.draftCount === 0;

  return (
    <Link
      href={`/pos/table/${table.id}`}
      transitionTypes={["table-open"]}
      className="flex h-full flex-col items-center gap-2 rounded-[var(--radius-lg)] py-1"
    >
      {/* ชื่อร่วมกับการ์ด/พื้นที่ทำงานของจอโต๊ะ (`sale-point-screen.tsx`) → โต๊ะขยายเป็นจอโต๊ะ ไม่ใช่ตัดภาพ (2026-12-21) */}
      <ViewTransition name={`table-${table.id}`} share={TABLE_MORPH} default="none">
      <TableShape
        seats={table.seats}
        tone={tone}
        corners={{
          // เวลานั่ง (2026-12-21) — ล่างหน้าโต๊ะ (ป้ายเร่งอยู่มุมบนขวา บนโต๊ะสี่เหลี่ยมเคยทับกัน) — เดินเองฝั่ง client · ไม่เน้นสี (นั่งนานเป็นเรื่องปกติ + พื้นถ่านกลืนสีถ่าน)
          start: table.session ? (
            <Elapsed
              since={table.session.openedAt.getTime()}
              initialMinutes={table.session.seatedMinutes}
              lateAfterMinutes={null}
              format="long"
            />
          ) : null,
          end: badge ? <span className="table-badge">{badge}</span> : null,
        }}
      >
        <span className="display max-w-full truncate text-[20px] leading-tight">{table.name}</span>
        {isOpen ? (
          <span className="display whitespace-nowrap text-[13px] tabular-nums">{formatMoney(table.runningTotal, currency)}</span>
        ) : (
          // เดิม opacity-60 ≈ 2.7:1 (ตก 4.5:1) — ใช้สีรองของ design ≈ 6.6:1 (โต๊ะว่างพื้นขาวเสมอ ไม่ต้องตามพื้นถ่าน)
          <span className="text-[13px] text-[var(--color-neutral-700)]">{t("pos.card.empty")}</span>
        )}
      </TableShape>
      </ViewTransition>

      <span className="flex flex-col items-center gap-0.5 text-center text-[13px] leading-snug text-[var(--color-neutral-700)]">
        {/* จำนวนที่นั่งทุกโต๊ะ (2026-12-21 · เดิมเฉพาะโต๊ะว่าง) */}
        <span>{tc("pos.card.seats", table.seats)}</span>

        {isOpen ? (
          <>
            {table.pendingItems > 0 ? <span>{tc("pos.card.preparing", table.pendingItems)}</span> : null}
            {table.draftCount > 0 ? <span>{t("pos.card.cartPending")}</span> : null}
            {nothingOrdered ? <span>{t("pos.card.notOrdered")}</span> : null}
            {!nothingOrdered && table.pendingItems === 0 && table.draftCount === 0 && !needsAttention ? (
              <span>{t("pos.card.allServed")}</span>
            ) : null}
          </>
        ) : null}
      </span>
    </Link>
  );
}
