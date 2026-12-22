import Image from "next/image";
import Link from "next/link";
import { ViewTransition } from "react";

import { TABLE_MORPH } from "@/lib/table-morph";

import { menuPricesAreFinal } from "@/lib/bill";
import { Elapsed } from "@/components/elapsed";
import { LiveRefresh } from "@/components/live-refresh";
import { PriceTag } from "@/components/price-tag";
import { PromoLineNote } from "@/components/promo-line-note";
import { RefreshAt } from "@/components/refresh-at";
import { refreshDelay } from "@/lib/refresh-delay";
import type { Currency } from "@/lib/generated/prisma/enums";
import { formatMoney } from "@/lib/money";
import { displayOrderNumber } from "@/lib/order-number";
import { orderItemStatusKey, orderStatusKey } from "@/lib/order-status";
import { canCancelOrderItem, canMoveServiceSession, canServeOrderItem } from "@/lib/rbac";
import { needsQueueNumber, salePointKey, showsInTableMap } from "@/lib/sale-point";
import { getT } from "@/lib/server/locale";
import { staffLineNames, type LineNameLookup } from "@/lib/server/menu-i18n-lines";
import { nextPromotionChangeAt } from "@/lib/server/promotions";
import { getCustomerMenu } from "@/lib/server/menu";
import {
  CUSTOMER_NAME_MAX_LENGTH,
  getMoveTargets,
  minutesSince,
  type PosOrder,
  type PosTableDetail,
} from "@/lib/server/pos";
import type { CurrentStaff } from "@/lib/server/staff-session";

import { CartPanel } from "./cart-panel";
import {
  CancelItemForm,
  CloseTableForm,
  CustomerNameForm,
  MoveTableForm,
  OpenTableForm,
  PosLineControls,
  PosPlaceOrderForm,
  ServeItemForm,
} from "./table-actions";

/**
 * จอสั่งอาหารของ "จุดขายหนึ่งจุด" — จอหลักที่พนักงานอยู่กับมันทั้งกะ (บทที่ 9)
 *
 * ── ทำไมเป็น component ไม่ใช่ page ──────────────────────────────────────
 * จอนี้ใช้ร่วมกันสองเส้นทาง และ **ต้องเป็นโค้ดชุดเดียวกันจริง ๆ** ไม่ใช่ก๊อปสองไฟล์:
 *   - `/pos/table/[tableId]`      — โต๊ะนั่ง (หารอบจากโต๊ะ)
 *   - `/pos/counter/[sessionId]`  — ซื้อกลับ (ระบุรอบมาตรง ๆ เพราะมีหลายบิลพร้อมกัน)
 *
 * ต่างกันแค่ **ที่อยู่ของลิงก์ (`base`) กับข้อความบนหัวจอ** ตรรกะทั้งหมด
 * เหมือนกันเป๊ะ ถ้าแยกเป็นสองไฟล์ วันหนึ่งจะมีที่หนึ่งที่ลืมแก้ แล้วซื้อกลับกับ
 * นั่งที่ร้านจะเริ่มทำงานไม่เหมือนกันโดยไม่มีใครตั้งใจ
 * (ท่าเดียวกับ `components/receipt-document.tsx` ในบทที่ 12)
 *
 * `sessionId` ที่ส่งเข้าไปในทุกฟอร์มคือสิ่งที่ทำให้ action รู้ว่าบิลไหน —
 * โต๊ะนั่งส่ง undefined ได้เพราะมีรอบเปิดทีละรอบ (ดู resolveOpenTarget ใน actions.ts)
 *
 * **เมนูกับตะกร้าอยู่จอเดียวกัน** ตาม design "Cafe POS": เมนูกินพื้นที่ซ้าย
 * ตะกร้าปักขวาถาวร 412px คั่นด้วยเส้น 2px รอบแรกผมแยกเมนูไปเป็นอีก route
 * ซึ่งผิดจุดประสงค์ของจอ POS — คนสั่งพูดกับลูกค้าไปกดไป ต้องเห็นตะกร้าโตขึ้น
 * ทันทีที่กดโดยไม่มีการเปลี่ยนหน้าคั่น และไม่ต้องกดย้อนกลับมาดูว่าสั่งอะไรไปแล้ว
 *
 * ตะกร้าที่เห็นตรงนี้คือ "ใบเดียวกัน" กับที่ลูกค้ากดจากมือถือ เพราะทั้งคู่ผูกกับ
 * ServiceSession เดียวกัน — พนักงานจึงเห็นของที่ลูกค้ากำลังเลือกอยู่ด้วย
 *
 * สองมุมมองสลับกันที่ฝั่งซ้ายผ่าน `?view=` (ไม่ใช่ client state เพื่อให้ยังเป็น
 * Server Component ล้วนและกดได้ก่อน JS โหลดเสร็จ):
 *   - `menu` (ค่าเริ่มต้น · ไม่มีแท็บของตัวเอง กดหมวดใดก็ได้) — หมวด + ตารางเมนู
 *   - `bills` — บิลที่ส่งเข้าครัวไปแล้ว + ปุ่มปิดรอบโต๊ะ
 */
export async function SalePointScreen({
  staff,
  detail,
  base,
  backHref,
  heading,
  subtitle,
  view,
  cat,
}: {
  staff: CurrentStaff;
  detail: PosTableDetail;
  /** ที่อยู่ตั้งต้นของทุกลิงก์ในจอนี้ เช่น `/pos/table/xxx` หรือ `/pos/counter/yyy` */
  base: string;
  /** ปุ่ม ‹ มุมซ้ายบนกลับไปไหน — ผังโต๊ะ หรือแถบคิวซื้อกลับ */
  backHref: string;
  /** ข้อความบนหัวจอ เช่น "โต๊ะ A1" หรือ "ซื้อกลับ · คิว 12" */
  heading: string;
  /** บรรทัดอ้างอิงเล็ก ๆ ที่ตัดทิ้งบนจอแคบ (จำนวนคน/เวลาเปิด/รหัส QR) */
  subtitle: string;
  view?: string;
  cat?: string;
}) {
  const { t, tc, locale } = await getT();
  const currency = staff.branch.currency;
  // เวลาที่ราคาโปรของร้านจะเปลี่ยน — จอที่เปิดค้างข้ามเวลาโปรโหลดใหม่เอง (spec โปรโมชัน §6.4)
  const nextPromotionChange = await nextPromotionChangeAt(staff.branch);
  const { table, session, orders, runningTotal } = detail;
  const cart = orders.find((order) => order.status === "DRAFT") ?? null;
  const sentOrders = orders.filter((order) => order.status !== "DRAFT");
  // กติกาเดียวกับ closeServiceSession(): ของที่ยกเลิกหมดแล้วไม่นับ — ไม่มีของเข้าครัว = ปิดบิลได้โดยไม่รับเงิน
  const canCloseWithoutPayment = !orders.some((order) => order.status !== "DRAFT" && order.status !== "CANCELLED");
  const cartItemCount = cart?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0;
  // ชื่อจาน/ตัวเลือกตามภาษาจอ (ทาง ก · 2026-11-25) — ไม่มีคำแปล = ชื่อหลักใน snapshot
  const names = await staffLineNames(
    staff.branch.tenantId,
    orders.flatMap((order) =>
      order.items.map((item) => ({ menuItemId: item.menuItemId, modifierIds: item.modifiers.map((modifier) => modifier.modifierId) })),
    ),
    locale,
  );

  const onBills = view === "bills";
  const backLabel = showsInTableMap(table.kind) ? t("pos.map.title") : t(salePointKey("COUNTER"));

  /**
   * ฟอร์มทุกใบต้องบอก action ว่าเป็นบิลใบไหน — ยกเว้นโต๊ะนั่งที่มีรอบเปิดทีละรอบ
   * ส่งไปก็ไม่ผิด แต่ส่ง undefined ไว้เพื่อให้เส้นทางเดิมของบทที่ 9 ไม่เปลี่ยนพฤติกรรมเลย
   */
  const sessionId = session && !showsInTableMap(table.kind) ? session.id : undefined;

  /**
   * ปลายทางของการย้าย/รวมโต๊ะ — ดึงเฉพาะเมื่อจะแสดงจริงเท่านั้น
   *
   * เงื่อนไขสามข้อ: เป็นโต๊ะนั่ง · รอบเปิดอยู่ · ตำแหน่งนี้ย้ายโต๊ะได้
   * (การซ่อนปุ่มไม่ใช่การกันสิทธิ์ — `table-move.ts` ตรวจซ้ำเองอีกชั้นเสมอ)
   */
  const moveTargets =
    session && showsInTableMap(table.kind) && canMoveServiceSession(staff.role)
      ? await getMoveTargets(staff.branchId, table.id)
      : null;

  // ดึงเมนูเฉพาะตอนที่โต๊ะเปิดอยู่จริง — โต๊ะว่างแสดงแค่ฟอร์มเปิดโต๊ะ ไม่ต้อง query
  const menu = session
    ? (await getCustomerMenu(staff.branch, locale)).filter((category) => category.items.length > 0)
    : [];
  const activeCategory = menu.find((category) => category.id === cat) ?? menu[0] ?? null;

  return (
    <main className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-[58px] flex-none items-stretch border-b border-[var(--color-line)]">
        <Link
          href={backHref}
          transitionTypes={["table-close"]}
          aria-label={t("common.back")}
          className="display flex flex-none items-center gap-1.5 border-r border-[var(--color-line)] px-3 text-[15px] whitespace-nowrap transition-colors hover:bg-[var(--color-accent-100)] lg:px-5"
        >
          {/* "← ผังโต๊ะ" / "← ซื้อกลับ" แทน ‹ เปล่า ๆ (2026-12-21) — จอแคบเหลือลูกศร */}
          <span aria-hidden className="text-xl leading-none">←</span>
          <span className="hidden md:inline">{backLabel}</span>
        </Link>

        <div className="flex flex-none items-baseline gap-3 border-r border-[var(--color-line)] px-4 py-0 lg:px-6 self-center">
          <span className="display text-[19px] whitespace-nowrap">{heading}</span>
          {/* เวลาตั้งแต่เปิดบิล — นับเองบนจอ (2026-12-21) · จำนวนคนไม่แสดง: pax เป็น 1 เสมอตั้งแต่ 2026-09-26 */}
          {session ? (
            <span className="kicker hidden whitespace-nowrap sm:inline">
              <Elapsed
                since={session.openedAt.getTime()}
                initialMinutes={minutesSince(session.openedAt)}
                lateAfterMinutes={null}
                format="long"
              />
            </span>
          ) : null}
        </div>

        <div className="flex min-w-0 flex-1 items-center justify-between gap-3 px-4 lg:gap-6 lg:px-6">
          {/*
            จำนวนคน/เวลาเปิด/รหัส QR เป็นข้อมูลอ้างอิงที่ดูนาน ๆ ครั้ง ไม่ใช่ของที่
            ต้องเห็นตลอด — จอแคบตัดทิ้งเพื่อให้ "ยอดสะสม" กับไฟสถานะ realtime
            ซึ่งเป็นสองอย่างที่พนักงานเหลือบมองทุกนาที ไม่ถูกเบียดจนหาย
          */}
          <span className="kicker hidden truncate lg:inline">{subtitle}</span>

          <span className="ml-auto flex items-center gap-3 whitespace-nowrap lg:gap-6">
            {/*
              จอนี้ต้อง realtime มากกว่าทุกจอในระบบ (บทที่ 8) เพราะเป็นจอเดียวที่
              "สองคนแก้ของชิ้นเดียวกันพร้อมกัน" ได้จริง: ลูกค้ากดใส่ตะกร้าจากมือถือ
              ขณะที่พนักงานยืนถือเครื่องอยู่ที่โต๊ะเดียวกัน — ตะกร้าเป็นใบเดียวกัน
              ถ้าจอไม่อัปเดตเอง พนักงานจะกดสั่งซ้ำของที่ลูกค้าเพิ่งใส่ไปเอง
            */}
            {/* ต่ำกว่า sm ซ่อนไฟ LIVE — หัวจอ 390px ไม่พอสำหรับไฟ + ปุ่ม "Tính tiền · ยอด" (วัดแล้วล้น)
                ซ่อนที่ <div> ครอบ ไม่ใช่ที่ตัวคอมโพเนนต์ (กฎ specificity ใน app/CLAUDE.md) · จอยังรีเฟรชเองเพราะ
                <LiveRefresh> ยัง mount อยู่ แค่มองไม่เห็น */}
            <div className="hidden sm:block">
              <LiveRefresh src="/api/realtime?screen=pos" className="text-[var(--color-accent-700)]" />
            </div>
            <RefreshAt delayMs={refreshDelay(nextPromotionChange)} />

            {session ? (
              <>
                {/*
                  ยอดสะสม (รวมตะกร้าที่ยังไม่ส่ง · ยังไม่รวมเซอร์วิสชาร์จ/VAT) — **ห้ามย้ายเข้าไปในปุ่มคิดเงิน**
                  ตัวเลขในปุ่มจ่ายถูกอ่านเป็น "ยอดที่ต้องจ่าย" ซึ่งไม่ตรงกับหน้าคิดเงิน (เคยลองแล้ว: ปุ่ม 185.000 · บิล 170.100)
                  · จอแคบกว่า sm ที่มีปุ่มคิดเงิน ซ่อนยอดนี้ (หัวจอ 390px ไม่พอสำหรับทั้งสองอย่าง — หน้าคิดเงินบอกยอดจริงอยู่แล้ว)
                */}
                <span className="hidden items-baseline gap-2 sm:flex lg:gap-3">
                  {/* ป้าย "ยอดสะสม" ตัดทิ้งบนจอแคบ — ตัวเลขที่มีสัญลักษณ์เงินนำหน้า
                      อยู่ตรงมุมนี้ อ่านออกอยู่แล้วว่าคือยอดของโต๊ะ ไม่ต้องมีป้ายบอก */}
                  <span className="kicker hidden sm:inline">{t("pos.card.runningTotal")}</span>
                  <span className="display text-[18px] lg:text-[24px]">
                    {formatMoney(runningTotal, currency)}
                  </span>
                </span>

                {/*
                  ทางเข้าหน้าคิดเงิน/รับชำระ (บทที่ 10-11) — ย้ายจากแถบแท็บมาหัวจอ (งาน UI ชิ้นที่ 2):
                  เดิมอยู่แถวเดียวกับหมวดเมนูและหน้าตาเหมือนหมวดที่ถูกเลือก ทั้งที่เป็น "การกระทำ"
                  · โผล่เฉพาะตอนมีของส่งครัวแล้ว (ไม่ใช่ปุ่มที่กดไปเจอหน้าเปล่า)
                */}
                {canCloseWithoutPayment ? (
                  <CloseTableForm
                    sessionId={session.id}
                    label={showsInTableMap(table.kind) ? t("pos.close.button") : t("pos.counter.remove")}
                  />
                ) : null}
                {sentOrders.length > 0 ? (
                  <Link
                    href={`${base}/bill`}
                    className="btn btn-primary h-10 px-4 text-[15px] whitespace-nowrap"
                  >
                    {t("pos.tab.checkout")}
                  </Link>
                ) : null}
              </>
            ) : null}
          </span>
        </div>
      </div>

      {!session ? (
        <div className="flex flex-1 items-start justify-center overflow-auto p-8">
          {/* ชื่อร่วมกับโต๊ะบนผังโต๊ะ (`table-<id>` · หน้า /pos) → แตะโต๊ะแล้วโต๊ะ "ขยาย" เป็นการ์ดนี้ · กดกลับแล้วหดคืน (2026-12-21) */}
          <ViewTransition name={`table-${table.id}`} share={TABLE_MORPH} default="none">
            <section className="panel w-full max-w-md p-6">
              <p className="kicker kicker-accent mb-4">{t("pos.table.empty")}</p>
              <h2 className="display mb-6 text-[28px]">{t("pos.table.openNamed", { name: table.name })}</h2>
              <OpenTableForm tableId={table.id} />
            </section>
          </ViewTransition>
        </div>
      ) : (
        /* จอแคบวางตะกร้าไว้ใต้เมนูเป็นแถบสรุป · จอกว้างวางไว้ขวาแบบ design เดิม
           โต๊ะที่เปิดแล้ว: โต๊ะบนผัง "ขยาย" เป็นพื้นที่ทำงานทั้งก้อน (ชื่อเดียวกับการ์ดเปิดโต๊ะ → กด "Mở bàn" แล้วการ์ดก็ขยายต่อ) */
        <ViewTransition name={`table-${table.id}`} share={TABLE_MORPH} default="none">
        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          <section className="flex min-h-0 min-w-0 flex-1 flex-col">
            {/* แถบหมวดเมนูเลื่อนแนวนอนได้เมื่อหมวดเยอะเกินความกว้างจอ
                (ร้านที่มี 12 หมวดบนแท็บเล็ตแนวตั้งคือเคสปกติ ไม่ใช่เคสสุดโต่ง) */}
            {/* จำนวนจานอยู่ "นอก" แถวที่เลื่อนได้ (2026-11-10 · เคยอยู่ท้ายแถวแล้วถูกตัดเหลือ "8 ite" เมื่อหมวดเกือบเต็มแถว)
                — หมวดเลื่อนในกล่องซ้าย ตัวนับปักขวาเห็นครบเสมอ */}
            {/* ขอบจางขวา = บอกว่ามีหมวดให้เลื่อนต่อ (2026-12-21) · ตัวนับจานย้ายไปเหนือกริด */}
            <div className="relative flex h-[58px] flex-none items-center border-b border-[var(--color-line)]">
            <div className="flex h-full min-w-0 flex-1 items-center gap-2 overflow-x-auto px-4 pr-12 [scrollbar-width:none]">
              {/* ไม่มีแท็บ "Thực đơn" ของตัวเอง — กดหมวดไหนก็คือมุมมองเมนู · "Món đã gửi" พื้นดำ ≠ หมวด (accent) */}
              <Link
                href={`${base}?view=bills`}
                className={`display flex h-10 flex-none items-center gap-2 rounded-full px-4 text-[15px] whitespace-nowrap transition-colors ${
                  onBills ? "bg-[var(--color-text)] text-white" : "hover:bg-[var(--color-accent-100)]"
                }`}
              >
                {t("pos.tab.bills")}
                <span className={onBills ? "tag tag-solid" : "tag tag-neutral"}>
                  {sentOrders.length}
                </span>
              </Link>

              {/* หมวดแสดงทั้งสองมุมมอง — กดหมวด = กลับมุมมองเมนูที่หมวดนั้น · ไฮไลต์เฉพาะตอนดูเมนู
                  (ปุ่มคิดเงินอยู่หัวจอแล้ว แถวนี้จึงมีแต่ "ที่จะดู" ไม่มี "สิ่งที่จะทำ") */}
              {menu.map((category) => (
                <Link
                  key={category.id}
                  href={`${base}?cat=${category.id}`}
                  className={`display flex h-10 flex-none items-center rounded-full px-4 text-[15px] whitespace-nowrap transition-colors ${
                    !onBills && category.id === activeCategory?.id
                      ? "bg-[var(--color-accent)] text-white"
                      : "hover:bg-[var(--color-accent-100)]"
                  }`}
                >
                  {category.name}
                </Link>
              ))}
            </div>
              <span
                aria-hidden
                className="pointer-events-none absolute inset-y-0 right-0 w-12 bg-gradient-to-l from-[var(--color-page)] to-transparent"
              />
            </div>

            <div className="min-h-0 flex-1 overflow-auto p-6">
              {onBills ? (
                <div className="flex flex-col gap-6">
                  {needsQueueNumber(table.kind) ? (
                    <div className="max-w-md">
                      <CustomerNameForm
                        sessionId={session.id}
                        customerName={session.customerName}
                        maxLength={CUSTOMER_NAME_MAX_LENGTH}
                      />
                    </div>
                  ) : null}

                  {sentOrders.length === 0 ? (
                    <p className="panel p-6 text-[var(--color-neutral-700)]">
                      {t("pos.bills.empty")}
                    </p>
                  ) : (
                    sentOrders.map((order) => (
                      <OrderCard
                        key={order.id}
                        order={order}
                        branchCode={staff.branch.code}
                        timezone={staff.branch.timezone}
                        canCancel={canCancelOrderItem(staff.role)}
                        canServe={canServeOrderItem(staff.role)}
                        currency={currency}
                        names={names}
                      />
                    ))
                  )}

                  {/*
                    ย้าย/รวมโต๊ะ — เฉพาะโต๊ะนั่ง เพราะบิลซื้อกลับไม่คิดเซอร์วิสชาร์จ
                    การขยับข้ามช่องทางจะเปลี่ยนยอดที่ลูกค้าต้องจ่ายโดยไม่มีใครกด
                    อะไรที่เกี่ยวกับเงินเลย (`lib/server/table-move.ts` ปฏิเสธไว้อีกชั้น)
                  */}
                  {moveTargets ? (
                    <div className="max-w-md">
                      <MoveTableForm
                        sessionId={session.id}
                        currentTotal={runningTotal}
                        currency={currency}
                        free={moveTargets.free}
                        occupied={moveTargets.occupied}
                      />
                    </div>
                  ) : null}

                </div>
              ) : !activeCategory ? (
                <p className="text-[var(--color-neutral-700)]">{t("pos.menu.none")}</p>
              ) : (
                <>
                <p className="kicker mb-3">
                  {activeCategory.name} · {tc("common.items", activeCategory.items.length)}
                </p>
                <ul className="ink-grid ink-grid-sparse grid-cols-1 sm:grid-cols-2 2xl:grid-cols-3">
                  {activeCategory.items.map((item) => (
                    <li key={item.id}>
                      <Link
                        href={`${base}/menu/${item.id}`}
                        className="flex h-[134px] items-stretch gap-4 bg-[var(--color-bg)] p-[18px] transition-colors hover:bg-[var(--color-accent-100)] active:bg-[var(--color-accent-200)]"
                      >
                        {/* รูปเมนูบนการ์ด POS (ผู้ใช้สั่ง 2026-11-10) — จานที่ไม่มีรูปไม่เว้นช่องว่าง ชื่อกินเต็มการ์ดเหมือนเดิม */}
                        {item.imageUrl ? (
                          <Image
                            src={item.imageUrl}
                            alt=""
                            width={98}
                            height={98}
                            className={
                              item.imageCutout
                                ? "size-[98px] shrink-0 object-contain"
                                : "size-[98px] shrink-0 rounded-[var(--radius-md)] object-cover"
                            }
                          />
                        ) : null}
                        <span className="flex min-w-0 flex-1 flex-col justify-between">
                          {/* มีรูปแล้วคอลัมน์ชื่อแคบลง — ชื่อยาวเคยตกสี่บรรทัดชนราคา จึงลดเป็น 16px + ตัดที่สามบรรทัด */}
                          <span className="display line-clamp-3 text-[16px] leading-tight text-pretty">
                            {item.name}
                          </span>
                          <span className="flex w-full items-end justify-end gap-2">
                            <PriceTag
                              price={item.basePrice}
                              listPrice={item.listPrice}
                              promotionName={item.promotionName}
                              currency={currency}
                              className="display text-[19px] whitespace-nowrap"
                            />
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
                </>
              )}
            </div>
          </section>

          <CartPanel itemCount={cartItemCount} totalLabel={formatMoney(cart?.subtotal ?? 0, currency)}>
            <div className="min-h-0 flex-1 overflow-auto">
              {!cart || cart.items.length === 0 ? (
                <p className="px-6 py-12 leading-relaxed text-[var(--color-neutral-600)]">
                  {t("pos.cart.empty")}
                </p>
              ) : (
                cart.items.map((line) => (
                  // สองแถว: ชื่อ + ราคา / ตัวเพิ่มลดชิดขวา (2026-11-10) — แถวเดียวเดิมบีบชื่อเหลือคำละบรรทัด
                  // เมื่อตะกร้ากว้าง 340px (iPad แนวนอน) เพราะตัวเพิ่มลด + ราคากินที่ไปเกือบครึ่ง
                  <div
                    key={line.id}
                    className="flex flex-col gap-2 border-b border-[var(--color-neutral-300)] px-6 py-4"
                  >
                    <div className="flex items-start gap-3">
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="display text-[16px]">{names.item(line.menuItemId, line.nameSnapshot)}</span>
                      {line.modifiers.length > 0 ? (
                        <span className="text-xs leading-snug text-[var(--color-neutral-700)]">
                          {line.modifiers.map((modifier) => names.modifier(modifier.modifierId, modifier.nameSnapshot)).join(" · ")}
                        </span>
                      ) : null}
                      <PromoLineNote
                        name={line.promotionNameSnapshot}
                        amount={line.unitDiscount * line.quantity}
                        currency={currency}
                        className="text-[var(--color-neutral-700)]"
                      />
                      {line.note ? (
                        <span className="text-xs text-[var(--color-accent-700)]">
                          {t("common.note", { note: line.note })}
                        </span>
                      ) : null}
                    </div>

                    <span className="display min-w-16 shrink-0 text-right text-[16px] whitespace-nowrap">
                      {formatMoney(line.lineTotal, currency)}
                    </span>
                    </div>

                    <div className="flex justify-end">
                      <PosLineControls
                        tableId={table.id}
                        sessionId={sessionId}
                        orderItemId={line.id}
                        quantity={line.quantity}
                      />
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="flex flex-none flex-col gap-2 border-t border-[var(--color-line)] px-6 py-4">
              {menuPricesAreFinal(staff.branch) ? null : <p className="kicker">{t("common.taxHint")}</p>}

              {/* "Món mới" = ยอดตะกร้าที่ยังไม่ส่ง ≠ "Tổng hóa đơn" บนหัวจอ (2026-12-21 · เดิมสองยอดชื่อคล้ายกันจนสับสน)
                  · ตัวเลขใหญ่ย้ายไปอยู่ในปุ่มส่ง — ปุ่มส่งครัวไม่ใช่ปุ่มจ่าย กฎ "ห้ามยอดในปุ่มคิดเงิน" จึงไม่เกี่ยว */}
              <div className="flex items-baseline justify-between">
                <span className="kicker">{t("pos.cart.total")}</span>
                <span className="display text-[18px] tabular-nums">{formatMoney(cart?.subtotal ?? 0, currency)}</span>
              </div>

              <div className="mt-2">
                <PosPlaceOrderForm
                  tableId={table.id}
                  sessionId={sessionId}
                  itemCount={cartItemCount}
                  label={
                    cartItemCount === 0
                      ? t("pos.cart.noItems")
                      : tc("pos.cart.send", cartItemCount, { total: formatMoney(cart?.subtotal ?? 0, currency) })
                  }
                />
              </div>
            </div>
          </CartPanel>
        </div>
        </ViewTransition>
      )}
    </main>
  );
}

async function OrderCard({
  order,
  branchCode,
  timezone,
  canCancel,
  canServe,
  currency,
  names,
}: {
  order: PosOrder;
  branchCode: string;
  timezone: string;
  canCancel: boolean;
  canServe: boolean;
  currency: Currency;
  names: LineNameLookup;
}) {
  const { t } = await getT();

  return (
    <article className="panel flex flex-col">
      <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-[var(--color-line)] px-5 py-3">
        <span className="display text-[17px] tabular-nums">{displayOrderNumber(branchCode, order.orderNumber)}</span>
        <span className="kicker">
          {order.placedAt ? formatTime(order.placedAt, timezone) : "—"} ·{" "}
          {t(orderStatusKey(order.status))} ·{" "}
          {order.placedByStaff ? order.placedByStaff.name : t("order.channel.customer")}
        </span>
      </div>

      <ul className="flex flex-col">
        {order.items.map((line) => {
          const cancelled = line.status === "CANCELLED";

          return (
            <li
              key={line.id}
              className="flex items-start justify-between gap-4 border-b border-[var(--color-neutral-300)] px-5 py-3"
            >
              <div
                className={`flex min-w-0 flex-col gap-1 ${cancelled ? "text-[var(--color-neutral-500)]" : ""}`}
              >
                <span className={cancelled ? "line-through" : "display text-[16px]"}>
                  {line.quantity}× {names.item(line.menuItemId, line.nameSnapshot)}
                </span>
                {line.modifiers.length > 0 ? (
                  <span className="text-xs text-[var(--color-neutral-700)]">
                    {line.modifiers.map((modifier) => names.modifier(modifier.modifierId, modifier.nameSnapshot)).join(" · ")}
                  </span>
                ) : null}
                {cancelled ? null : (
                  <PromoLineNote
                    name={line.promotionNameSnapshot}
                    amount={line.unitDiscount * line.quantity}
                    currency={currency}
                    className="text-[var(--color-neutral-700)]"
                  />
                )}
                {line.note ? (
                  <span className="text-xs text-[var(--color-accent-700)]">
                    {t("common.note", { note: line.note })}
                  </span>
                ) : null}
                {cancelled && line.cancelReason ? (
                  <span className="text-xs text-[var(--color-accent-700)]">
                    {t("pos.order.cancelReason", { reason: line.cancelReason })}
                  </span>
                ) : null}
                {!cancelled && canCancel ? <CancelItemForm orderItemId={line.id} /> : null}
              </div>

              <div className="flex shrink-0 flex-col items-end gap-1 text-right">
                <span className="tag tag-neutral">{t(orderItemStatusKey(line.status))}</span>
                <span
                  className={
                    cancelled
                      ? "text-[var(--color-neutral-500)] line-through"
                      : "display text-[16px]"
                  }
                >
                  {formatMoney(line.lineTotal, currency)}
                </span>
                {/* ป้ายสถานีรายบรรทัดตัดทิ้ง (ซ้ำทุกบรรทัด) · คงแต่ "Tự lấy" — ของที่ไม่ผูกสถานี
                    หยิบจากตู้เย็นหน้าร้าน ไม่เคยขึ้นจอครัว (lib/server/cart.ts ตอน placeOrder) */}
                {line.station ? null : <span className="kicker">{t("pos.order.selfServe")}</span>}

                {/* ปุ่มเสิร์ฟอยู่ทั้งที่นี่และบนจอครัว — ที่นี่คือทางเดียวที่ปิด
                    รายการซึ่งไม่ผ่านครัวได้ (บทที่ 8) */}
                {line.status === "READY" && canServe ? (
                  <ServeItemForm orderItemId={line.id} />
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>

      <div className="flex items-baseline justify-between px-5 py-3">
        <span className="kicker">{t("pos.order.total")}</span>
        <span className="display text-[20px]">{formatMoney(order.subtotal, currency)}</span>
      </div>
    </article>
  );
}

function formatTime(value: Date, timeZone: string) {
  return new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit" }).format(
    value,
  );
}
