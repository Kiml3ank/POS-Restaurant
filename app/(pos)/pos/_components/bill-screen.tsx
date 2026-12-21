import { BrandLogo } from "@/components/brand-logo";
import Link from "next/link";

import { LiveRefresh } from "@/components/live-refresh";
import { PreBillDocument } from "@/components/pre-bill-document";
import { PromoLineNote } from "@/components/promo-line-note";
import { displayBillNumber, displayOrderNumber } from "@/lib/order-number";
import { formatBp } from "@/lib/bill";
import { formatMoney, formatMoneyDelta } from "@/lib/money";
import { orderItemStatusKey } from "@/lib/order-status";
import { paymentMethodKey } from "@/lib/payment-method";
import { canSetStaffMeal, canTakePayment } from "@/lib/rbac";
import { salePointDisplayName, showsInTableMap } from "@/lib/sale-point";
import { billQrSvg } from "@/lib/server/bill-qr";
import type { TableBill } from "@/lib/server/billing";
import type { DemoPayPanel } from "@/lib/server/demo-bank";
import type { PaymentReceipt } from "@/lib/server/payment";
import { prisma } from "@/lib/server/db";
import { getT } from "@/lib/server/locale";
import { staffLineNames } from "@/lib/server/menu-i18n-lines";
import { appOrigin } from "@/lib/server/request-origin";
import type { CurrentStaff } from "@/lib/server/staff-session";

import { PaymentPanel } from "./payment-panel";
import { PreBillPrintButton } from "./pre-bill-print-button";
import { StaffMealPanel } from "./staff-meal-panel";
import { formatDateTime as formatStaffDateTime } from "@/lib/date-format";

/**
 * หน้าคิดเงินและรับเงินของโต๊ะ (บทที่ 10 คิด · บทที่ 11 รับ)
 *
 * ── หน้าเดียว สองโหมด ───────────────────────────────────────────────────
 * ไม่มี `?paid` = บิลที่ยังไม่ปิด (อ่านยอด + รับเงิน)
 * มี `?paid=<id>` = สรุปการรับเงินที่เพิ่งเกิดขึ้น (อ่านจาก snapshot ล้วน)
 *
 * ต้องเป็นหน้าเดียวกันเพราะพอปิดบิลแล้ว **รอบโต๊ะถูกปิดไปด้วย** หน้าคิดเงิน
 * ปกติจะไม่มีอะไรให้แสดงอีกเลย (getTableBill คืน session = null) ถ้าไม่มีโหมด
 * ที่สอง แคชเชียร์จะกดยืนยันแล้วเจอหน้า "โต๊ะนี้ยังไม่ได้เปิด" ซึ่งอ่านแล้ว
 * เหมือนระบบพัง ทั้งที่เพิ่งรับเงินสำเร็จ — และจะไม่มีที่ให้ดูเงินทอนด้วย
 *
 * ── ⚠ การรับเงินในก้อนนี้เป็นโหมดสาธิต ─────────────────────────────────
 * ไม่ได้ต่อกับ payment gateway จริง แคชเชียร์กดยืนยันเองว่าได้รับเงินแล้ว
 * (ดูรายละเอียดและสิ่งที่ต้องแก้วันที่ต่อของจริงใน lib/server/payment.ts)
 *
 * ── ทำไมต้องแยกเป็นหน้าใหม่ ทั้งที่ CLAUDE.md ห้ามแยกเมนูกับตะกร้า ──────
 * กฎข้อนั้นคุมจังหวะ "รับออร์เดอร์" ซึ่งพนักงานคุยกับลูกค้าไปกดไป จอเปลี่ยน
 * ไม่ได้ · การคิดเงินเป็นจังหวะคนละแบบ: หยุดคุย ยืนอ่านตัวเลขด้วยกันกับลูกค้า
 * แล้วจอควรมีแต่ตัวเลขบิล ไม่มีเมนูให้กดพลาด — เป็นคนละงานจึงเป็นคนละหน้า
 */
export async function BillScreen({
  staff,
  detail,
  base,
  heading,
  sessionId,
  demoPay = null,
}: {
  staff: CurrentStaff;
  detail: TableBill;
  /** ที่อยู่ของจอสั่งอาหารที่บิลนี้สังกัด — ปุ่ม ‹ และปุ่ม "ยังไม่รับเงิน" กลับไปที่นี่ */
  base: string;
  /** ข้อความบนหัวจอ เช่น "คิดเงิน · โต๊ะ A1" หรือ "คิดเงิน · ซื้อกลับ คิว 12" */
  heading: string;
  /** บิลใบไหน — จำเป็นเฉพาะจุดขายที่มีหลายบิลเปิดพร้อมกัน (เคาน์เตอร์ซื้อกลับ) */
  sessionId?: string;
  /** QR ธนาคารสาธิตของบิลนี้ (จาก `?qr=`) — null = ยังไม่ได้สร้าง */
  demoPay?: DemoPayPanel | null;
}) {
  const { t, tc, locale } = await getT();
  const { table, session, lines, bill, discountBp, unservedCount, isEmpty } = detail;
  const currency = detail.branch.currency;
  const tenantName =
    (await prisma.tenant.findUnique({ where: { id: detail.branch.tenantId }, select: { name: true } }))?.name ??
    detail.branch.name;
  // ชื่อจาน/ตัวเลือกตามภาษาจอ (ทาง ก · 2026-11-25) — ใบที่พิมพ์ยังใช้ชื่อหลักจาก snapshot
  const names = await staffLineNames(
    detail.branch.tenantId,
    lines.map((line) => ({ menuItemId: line.menuItemId, modifierIds: line.modifierRefs.map((modifier) => modifier.modifierId) })),
    locale,
  );

  /**
   * รายชื่อพนักงานสำหรับช่อง "ใครกิน" (บทที่ 13)
   *
   * เฉพาะคนที่ยัง active ในสาขานี้ — คนที่ลาออกแล้วต้องไม่โผล่ในลิสต์
   * (server ตรวจซ้ำอีกชั้นใน setStaffMeal() การกรองตรงนี้เป็นแค่เรื่องหน้าจอ)
   */
  const staffOptions = session
    ? await prisma.staff.findMany({
        where: { branchId: staff.branchId, isActive: true },
        orderBy: { code: "asc" },
        select: { id: true, name: true, code: true },
      })
    : [];

  return (
    <main className="flex min-h-0 flex-1 flex-col">
      <div data-print-hide className="flex h-[58px] flex-none items-stretch border-b border-[var(--color-line)]">
        <Link
          href={base}
          aria-label={t("common.back")}
          className="flex w-14 flex-none items-center justify-center border-r border-[var(--color-line)] text-xl leading-none transition-colors hover:bg-[var(--color-accent-100)]"
        >
          ‹
        </Link>

        <div className="flex flex-none items-center border-r border-[var(--color-line)] px-4 lg:px-6">
          <span className="display text-[19px] whitespace-nowrap">{heading}</span>
        </div>

        <div className="flex min-w-0 flex-1 items-center justify-end gap-3 px-4 lg:px-6">
          {/* ยอดเปลี่ยนได้ระหว่างที่ยืนอ่านอยู่ ถ้าลูกค้ากดสั่งเพิ่มจากมือถือ (บทที่ 8) */}
          <LiveRefresh src="/api/realtime?screen=pos" className="text-[var(--color-accent-700)]" />
        </div>
      </div>

      {!session ? (
        <EmptyState
          title={t("bill.empty.notOpenTitle")}
          detail={t("bill.empty.notOpenDetail")}
          href={base}
          backLabel={t("common.back")}
        />
      ) : isEmpty ? (
        <EmptyState
          title={t("bill.empty.noItemsTitle")}
          detail={t("bill.empty.noItemsDetail")}
          href={base}
          backLabel={t("common.back")}
        />
      ) : (
        /*
          จอกว้าง: สองแพเนลเลื่อนแยกกัน (ยอดรวมต้องอยู่กับที่ตลอดเวลา)
          จอแคบ: เลื่อนเป็นหน้าเดียวยาว ๆ — ถ้าแบ่งเป็นสองกล่องที่เลื่อนแยกกัน
          บนจอสูง 800px ตารางรายการจะเหลือพื้นที่แค่ประมาณหนึ่งบรรทัดครึ่ง
          แล้วพนักงานต้องเลื่อนในกล่องจิ๋ว ๆ เพื่ออ่านบิลให้ลูกค้าฟัง
        */
        <div data-print-hide className="flex min-h-0 flex-1 flex-col overflow-auto lg:flex-row lg:overflow-hidden">
          {/* ── ซ้าย: รายการทั้งหมดในรอบโต๊ะนี้ ───────────────────────── */}
          {/* "ใบบิลกระดาษ" บนเวทีเทา (ผู้ใช้ขอ 2026-12-21 · แบบ DuayChai/ChaiMueang): กดคิดเงินแล้วใบเลื่อนขึ้นมาวาง
              CSS `.bill-paper` ใน globals.css · ปุ่ม/แผงของพนักงาน (มื้อพนักงาน) อยู่ **นอก** กระดาษ — ไม่ใช่ข้อมูลบนบิล */}
          <section className="flex min-w-0 flex-none flex-col bg-[var(--color-neutral-100)] lg:min-h-0 lg:flex-1">
            <div className="p-4 lg:min-h-0 lg:flex-1 lg:overflow-auto lg:p-8">
              <article className="bill-paper mx-auto w-full max-w-[520px] bg-white px-5 pt-6 pb-9 sm:px-7">
                <header className="flex flex-col items-center gap-0.5 text-center">
                  <BrandLogo className="mb-1 w-[62%] max-w-[210px]" />
                  <span className="text-[13px] font-semibold">{tenantName}</span>
                  <span className="text-[13px] text-[var(--color-neutral-700)]">{detail.branch.name}</span>
                </header>
                <p className="display mt-4 border-y border-[var(--color-neutral-300)] py-2 text-center text-[14px] tracking-[0.08em] uppercase">
                  {t("bill.preBillTitle")}
                </p>
                <dl className="flex flex-col gap-1 border-b border-dashed border-[var(--color-neutral-300)] py-3 text-[13px]">
                  <PaperMeta label={t("receipt.billNumber")} value={displayBillNumber(detail.branch.code, [...new Set(lines.map((line) => line.orderNumber))])} />
                  <PaperMeta label={t("receipt.date")} value={formatStaffDateTime(new Date(), detail.branch.timezone)} />
                  <PaperMeta label={t("receipt.staff")} value={staff.name} />
                </dl>
              {/* รายละเอียดแบบตารางเดิม (เลขออร์เดอร์ · สถานะ · เวลาเลือก/ส่ง · ราคาต่อหน่วย) บนกระดาษใหม่
                  — ผู้ใช้ชอบรายละเอียดเดิม แต่อยากได้ "การแสดงบิล" แบบใหม่ (2026-12-21) */}
              <table className="table bill-paper-table mt-2">
                <thead>
                  <tr>
                    <th>{t("bill.col.item")}</th>
                    <th className="w-16 text-right sm:w-20">{t("bill.col.qty")}</th>
                    {/* จอแคบตัดคอลัมน์นี้ทิ้งแล้วไปแสดงใต้ชื่อเมนูแทน — สี่คอลัมน์
                        ที่ 390px ทำให้ชื่อเมนูแตกเป็นสามบรรทัดจนอ่านยากกว่าเดิม */}
                    <th className="hidden w-32 text-right sm:table-cell">{t("bill.col.unitPrice")}</th>
                    <th className="w-28 text-right sm:w-32">{t("bill.col.total")}</th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((line) => (
                    <tr key={line.id}>
                      <td>
                        <span className="display text-[15px]">{names.item(line.menuItemId, line.name)}</span>
                        {line.modifiers.length > 0 ? (
                          <span className="block text-xs text-[var(--color-neutral-700)]">
                            {line.modifierRefs.map((modifier) => names.modifier(modifier.modifierId, modifier.name)).join(" · ")}
                          </span>
                        ) : null}
                        {line.note ? (
                          <span className="block text-xs text-[var(--color-accent-700)]">
                            {t("common.note", { note: line.note })}
                          </span>
                        ) : null}
                        {/* ต้องเป็น block — บรรทัดที่ไม่มีตัวเลือก/หมายเหตุมาคั่น
                            จะมีเลขบิลไปต่อท้ายชื่อเมนูในบรรทัดเดียวกัน อ่านเป็น
                            "น้ำเปล่า#20260822-0003" ซึ่งดูเหมือนชื่อเมนูเพี้ยน */}
                        <PromoLineNote
                          name={line.promotionName}
                          amount={line.promotionDiscount}
                          currency={currency}
                          className="text-[var(--color-neutral-700)]"
                        />
                        <span className="kicker block tabular-nums">
                          {displayOrderNumber(detail.branch.code, line.orderNumber)} ·{" "}
                          {t(orderItemStatusKey(line.status))}
                        </span>
                        {/* เวลาเริ่มเลือก (ตะกร้าสร้างตอนใส่ชิ้นแรก) กับเวลาส่ง — feedback อาจารย์ 2026-11-07 */}
                        <span className="block text-xs text-[var(--color-neutral-700)] tabular-nums">
                          {/* แต่ละวลีห้ามแตกบรรทัด — จอ 390px เคยตัดเป็น "Gửi lúc / 14:04" */}
                          <span className="whitespace-nowrap">
                            {t("order.addedAt", { time: formatClock(line.orderCreatedAt, detail.branch.timezone) })}
                          </span>
                          {line.orderPlacedAt ? (
                            <>
                              {" · "}
                              <span className="whitespace-nowrap">
                                {t("order.sentAt", { time: formatClock(line.orderPlacedAt, detail.branch.timezone) })}
                              </span>
                            </>
                          ) : null}
                        </span>
                        {/* ราคา/หน่วยของจอแคบ ที่ตัดคอลัมน์ทิ้งไป */}
                        <span className="block text-xs text-[var(--color-neutral-700)] sm:hidden">
                          {t("bill.each", { price: formatMoney(line.unitPrice, currency) })}
                        </span>
                      </td>
                      <td className="text-right tabular-nums">{line.quantity}</td>
                      <td className="hidden text-right tabular-nums sm:table-cell">
                        {formatMoney(line.unitPrice, currency)}
                      </td>
                      <td className="display text-right tabular-nums">
                        {formatMoney(line.lineTotal, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/*
                ── สรุปยอดอยู่ใต้รายการอาหาร ไม่ใช่ในแพเนลขวา ────────────────
                นี่คือลำดับที่บิลกระดาษใช้อยู่แล้ว: รายการ → ยอดย่อย → ภาษี
                และมันแก้ปัญหาพื้นที่พร้อมกัน — คอลัมน์ซ้ายว่างเกือบทั้งจอ ส่วนแพเนลขวา
                ต้องยัด ยอดรวม + วิธีจ่าย + ช่องรับเงิน + ปุ่มลัด + เงินทอน + ปุ่มยืนยัน
                จนเหลือที่ให้รายละเอียดแค่บรรทัดเดียว (ผู้ใช้รายงานว่าอ่านไม่ได้)

                แพเนลขวาจึงเหลือเฉพาะสิ่งที่ต้องเห็นตลอดเวลาตอนรับเงิน:
                คำเตือน · ยอดรวม · แผงรับเงิน

                จำกัดความกว้างไว้ เพราะแถว "ป้าย ... จำนวนเงิน" ที่กว้าง 900px
                ทำให้สายตาลากจากป้ายไปหาตัวเลขไม่ถึง
              */}
              <div className="flex flex-col gap-3 border-t border-dashed border-[var(--color-neutral-300)] pt-4">
                {/* ส่วนลดโปรถูกหักในราคาต่อบรรทัดแล้ว — แถวนี้บอกยอดเท่านั้น ไม่หักซ้ำ (subtotal ด้านล่างเป็นยอดหลังโปร) */}
                {detail.promotionTotal > 0 ? (
                  <Row
                    muted
                    label={t("bill.promotionTotal")}
                    value={formatMoneyDelta(-detail.promotionTotal, currency)}
                  />
                ) : null}
                <Row label={t("bill.subtotal")} value={formatMoney(bill.subtotal, currency)} />

                {bill.discountAmount > 0 ? (
                  <Row
                    label={
                      session?.staffCustomer
                        ? t("bill.staffDiscount", {
                            name: session.staffCustomer.name,
                            pct: formatBp(discountBp),
                          })
                        : t("bill.discount")
                    }
                    value={`-${formatMoney(bill.discountAmount, currency)}`}
                    accent
                  />
                ) : null}

                {bill.serviceChargeBp > 0 ? (
                  <Row
                    label={t("bill.serviceCharge", { pct: formatBp(bill.serviceChargeBp) })}
                    value={formatMoney(bill.serviceChargeAmount, currency)}
                  />
                ) : null}

                {bill.pricesIncludeVat ? null : <div className="rule my-1" />}

                {/*
                ข้อความ VAT ต่างกันตามว่าราคารวม VAT แล้วหรือยัง
                ไม่ใช่แค่ถ้อยคำ — ตัวเลขที่ได้มาจากคนละสูตร (ดู lib/bill.ts)
                และบรรทัดนี้คือสิ่งที่ต้องตรงกับใบกำกับภาษีในบทที่ 12
              */}
                {/* ราคารวม VAT แล้ว = ไม่แสดงบรรทัด VAT (ผู้ใช้ขอ 2026-11-07 · VAT ยัง snapshot ลง Payment ตามเดิม) */}
                {bill.pricesIncludeVat ? null : (
                  <Row
                    label={t("bill.vat", { pct: formatBp(bill.vatRateBp) })}
                    value={formatMoney(bill.vatAmount, currency)}
                  />
                )}

                {/*
                ── แผงติดธงพนักงานอยู่ท้ายสรุปยอด ในคอลัมน์ซ้าย ────────────────
                ห้ามย้ายกลับไปแพเนลขวา: รอบแรกวางไว้เหนือปุ่มรับเงินซึ่งเป็นโซน
                `flex-none` ผลคือโซนยอดเงินถูกบีบจาก 336px เหลือ 148px แล้ว
                **"รวมทั้งสิ้น" หลุดออกนอกจอ** ที่จอเตี้ยกว่า 900px

                **กฎ: อะไรที่เพิ่มเข้าไปในโซน `flex-none` ของแพเนลที่มีโซน
                `overflow-auto` อยู่ด้วย จะไปกินพื้นที่ของโซนนั้นเสมอ**

                เส้นคั่นด้านล่างบังคับต้องมี — ถ้าไม่มี ฟอร์มจะไปต่อท้ายแถว VAT
                แล้วถูกอ่านเป็น "แถวยอดเงินอีกแถว" (ผู้ใช้รายงานเข้ามาจริงว่า
                เข้าใจว่าทุกบิลถูกลด 10% ไปแล้ว)
              */}
                <div className="mt-1 flex items-baseline justify-between gap-3 border-y-[3px] border-double border-[var(--color-neutral-900)] py-2.5">
                  <span className="display text-[15px]">{t("bill.grandTotal")}</span>
                  <span className="display text-[26px] tabular-nums">{formatMoney(bill.grandTotal, currency)}</span>
                </div>
              </div>
              </article>

              <div className="mx-auto mt-6 flex w-full max-w-[520px] flex-col gap-3">
                <StaffMealPanel
                  tableId={table.id}
                  sessionId={sessionId}
                  staffOptions={staffOptions}
                  currentStaffCustomer={session.staffCustomer}
                  discountLabel={formatBp(detail.branch.staffMealDiscountBp)}
                  canEdit={canSetStaffMeal(staff.role)}
                />
              </div>
            </div>
          </section>

          {/* ── ขวา: ยอดที่ต้องจ่าย ───────────────────────────────────── */}
          {/* กว้างเท่าตะกร้าในหน้าโต๊ะเสมอ — สองแพเนลนี้อยู่ตำแหน่งเดียวกันบนจอ
              พนักงานสลับไปมาระหว่างสองหน้านี้ตลอดเวลา ความกว้างที่ขยับไปมาทำให้สายตาเสียจังหวะ */}
          <aside
            id="pay-panel"
            className="flex flex-none scroll-mt-4 flex-col border-t border-[var(--color-line)] bg-[var(--color-neutral-100)] lg:w-[340px] lg:border-t-0 lg:border-l xl:w-1/3 xl:max-w-[560px] xl:min-w-[412px]"
          >
            {/* ยอดอยู่บรรทัดเดียวกับหัว "ต้องจ่าย" (2026-12-21 · เดิมหัวไม่มีตัวเลข ยอดอยู่อีกแถว) */}
            <div className="flex flex-none items-baseline justify-between gap-3 border-b border-[var(--color-line)] px-6 py-4">
              <span className="display text-[18px]">{t("bill.amountDue")}</span>
              <span className="display text-[30px] whitespace-nowrap tabular-nums">{formatMoney(bill.grandTotal, currency)}</span>
            </div>

            {/*
              ── แพเนลขวาเหลือเฉพาะของที่ต้องเห็นตลอดตอนรับเงิน ────────────────
              คำเตือน · ยอดรวม · แผงรับเงิน — รายละเอียดยอดย้ายไปอยู่ใต้รายการอาหาร
              ในคอลัมน์ซ้ายแล้ว (ดูเหตุผลที่นั่น)

              ประวัติที่ต้องรู้ก่อนย้ายอะไรกลับเข้ามา: ตอนที่แพเนลนี้ถือทั้งรายละเอียด
              และแผงรับเงิน โซน `overflow-auto` เหลือ 121px จากที่ต้องการ 321px
              ที่จอสูง 700px แล้ว **ยอดรวมถูกตัดหายโดยไม่มีอะไรล้น** —
              เทสต์วัด overflow จึงตอบว่า "ผ่าน" มาตลอด

              `overflow-auto` ตรงนี้เป็นตาข่ายรองรับ ไม่ใช่พฤติกรรมปกติ:
              เนื้อหาที่เหลือสูงราว 550px ซึ่งพอดีทุกจอตั้งแต่ 700px ขึ้นไป
            */}
            <div className="flex flex-col gap-3 border-t border-[var(--color-line)] px-6 py-4 lg:min-h-0 lg:flex-1 lg:overflow-auto">
              {unservedCount > 0 ? (
                <p role="status" className="alert">
                  {tc("bill.unserved", unservedCount)}
                </p>
              ) : null}

              {/* พิมพ์ใบก่อนจ่ายได้ทุกเมื่อ — QR บนใบชี้หน้าสถานะบิล (จ่ายแล้วหรือยัง · 2026-11-08) · ย้ายจากหัวแพเนลลงมาให้ยอดอยู่บนหัว */}
              {session && !isEmpty ? (
                <div className="flex justify-end">
                  <PreBillPrintButton label={t("bill.printPreBill")} />
                </div>
              ) : null}

              <PaymentPanel
                tableId={table.id}
                sessionId={sessionId}
                currency={currency}
                grandTotal={bill.grandTotal}
                canTake={canTakePayment(staff.role)}
                demoPay={demoPay}
              />
              <Link href={base} className="btn btn-ghost btn-block h-10 text-[13px]">
                {t("bill.backNoPayment")}
              </Link>
            </div>
          </aside>
        </div>
      )}

      {/*
        แถบจ่ายติดล่างจอแคบ (2026-12-21 · รีวิว UI: ปุ่มจ่ายตกใต้ขอบจอ ต้องเลื่อนผ่านรายการทั้งบิล)
        เป็น **ลิงก์ไปแผงรับเงิน ไม่ใช่ฟอร์มที่สอง** — ฟอร์มซ้ำสองใบ = useActionState เดินซ้อน (กฎใน app/CLAUDE.md)
        · อยู่นอกโซน overflow-auto และเตี้ย (กฎ "ของใน flex-none กินพื้นที่โซนที่เลื่อนได้") · จอ lg ขึ้นไปแผงอยู่ขวาเห็นตลอด ไม่ต้องมี
      */}
      {session && !isEmpty && canTakePayment(staff.role) ? (
        <div data-print-hide className="flex flex-none items-center justify-between gap-3 border-t border-[var(--color-line)] bg-[var(--color-bg)] px-4 py-2 lg:hidden">
          <span className="flex flex-col">
            <span className="kicker">{t("bill.amountDue")}</span>
            <span className="display text-[20px] whitespace-nowrap tabular-nums">{formatMoney(bill.grandTotal, currency)}</span>
          </span>
          <a href="#pay-panel" className="btn btn-primary h-12 px-6 whitespace-nowrap">
            {t("bill.goToPay")} ↓
          </a>
        </div>
      ) : null}

      {/* ── ใบที่พิมพ์ให้ลูกค้า (2026-11-07) — หน้าตาเดียวกับใบเสร็จ · ขึ้นเฉพาะตอนพิมพ์ ───────────────────
          QR = หน้าสถานะบิล (2026-11-08 · `lib/server/bill-qr.ts`) ไม่ใช่คำขอ DemoPay — ใบที่พิมพ์ไว้นาน/สั่งเพิ่มหลังพิมพ์
          ยังสแกนได้ และสแกนหลังจ่ายแล้วขึ้น "Đã thanh toán" · มีทุกครั้งที่บิลมีของ (ไม่ต้องกดสร้าง QR ก่อน) */}
      {session && !isEmpty ? (
        <PreBillDocument
          detail={detail}
          tenantName={tenantName}
          staffName={staff.name}
          qrSvg={await billQrSvg(await appOrigin(), {
            sessionId: session.id,
            branchId: staff.branchId,
            staffId: staff.id,
          })}
        />
      ) : null}
    </main>
  );
}

/**
 * สรุปหลังรับเงินเสร็จ (บทที่ 11)
 *
 * **ทุกตัวเลขบนหน้านี้อ่านจาก snapshot ในแถว Payment เท่านั้น** ไม่ได้คิดใหม่และ
 * ไม่ได้อ่านอัตราจาก Branch — เป็นรูปแบบเดียวกับที่ใบเสร็จย้อนหลังในบทที่ 12
 * ต้องใช้ ถ้าวันนี้ร้านขึ้นเซอร์วิสชาร์จ หน้านี้ของบิลเมื่อวานต้องไม่ขยับตาม
 */
export async function PaidSummary({ receipt, base }: { receipt: PaymentReceipt; base: string }) {
  const { t, locale } = await getT();
  const { payment, lines } = receipt;
  const currency = payment.currency;
  const names = await staffLineNames(
    payment.branch.tenantId,
    lines.map((line) => ({ menuItemId: line.menuItemId, modifierIds: line.modifierRefs.map((modifier) => modifier.modifierId) })),
    locale,
  );
  /**
   * หัวเรื่องของหน้าสรุปต้องพูดภาษาของช่องทางที่ขาย ไม่ใช่ "โต๊ะ" เสมอ
   * — บิลซื้อกลับที่ขึ้นว่า "โต๊ะ เคาน์เตอร์ซื้อกลับ" อ่านแล้วสะดุดทุกครั้ง
   */
  const tableName = salePointDisplayName(payment.serviceSession.salePoint, payment.serviceSession, t);

  /**
   * เลขบิลอยู่ "หัวเอกสารครั้งเดียว" ไม่ใช่ต่อท้ายทุกบรรทัด
   *
   * ต่างจากหน้าคิดเงิน (ที่บิลยังเปิดอยู่) ซึ่งแปะเลขไว้ทุกบรรทัดโดยตั้งใจ เพราะ
   * ที่นั่นลูกค้ากำลังไล่เทียบว่า "รอบที่สั่งตอนแรก" กับ "ที่สั่งเพิ่มทีหลัง" ตรงไหม
   * แต่พอจ่ายจบแล้วมันคือเอกสารใบเดียว การเห็นเลขเดิมซ้ำสี่บรรทัดทำให้อ่านเป็น
   * "สรุปของออร์เดอร์" แทนที่จะเป็น "บิล" — รอบโต๊ะที่มีหลายออร์เดอร์จึงลิสต์
   * เลขทั้งหมดไว้ที่หัวแทน
   */
  const orderNumbers = [...new Set(lines.map((line) => line.orderNumber))];
  const tenantName =
    (await prisma.tenant.findUnique({ where: { id: payment.branch.tenantId }, select: { name: true } }))?.name ??
    payment.branch.name;

  return (
    <main className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-[58px] flex-none items-stretch border-b border-[var(--color-line)]">
        <div className="flex flex-none items-center border-r border-[var(--color-line)] px-4 lg:px-6">
          <span className="display text-[19px] whitespace-nowrap">
            {t("bill.paidHeading", { name: tableName })}
          </span>
        </div>
        <div className="flex min-w-0 flex-1 items-center justify-end gap-3 px-4 lg:px-6">
          <span className="tag tag-solid">{t(paymentMethodKey(payment.method))}</span>
        </div>
      </div>

      {/*
        ── ใบบิลใบเดียว ไม่ใช่สองแพเนล ──────────────────────────────────
        หน้าคิดเงิน (ก่อนจ่าย) แบ่งซ้าย-ขวาเพราะฝั่งขวาคือ "แป้นรับเงิน" ที่ต้องกด
        แต่พอจ่ายจบแล้วไม่เหลืออะไรให้กดอีก หน้านี้จึงเป็น **เอกสาร** —
        รายการกับยอดรวมต้องไหลต่อกันในคอลัมน์เดียวแบบใบเสร็จจริง เพื่อให้อ่าน
        ไล่จากบนลงล่างทีเดียวจบ และยื่นจอให้ลูกค้าดูได้โดยไม่ต้องอธิบายว่า
        ตัวเลขฝั่งขวามาจากรายการฝั่งซ้ายยังไง
      */}
      {/*
        จ่ายแล้ว = จอ "เสร็จ" แบบ DuayChai (ผู้ใช้ส่งภาพ 2026-12-21): ซ้าย ✓ + "Đã thanh toán ยอด" + เลขบิล · วิธีจ่าย + ปุ่ม
        ขวา ใบเสร็จกระดาษแคบเลื่อนขึ้นมา · จอแคบ ซ้อนบนลงล่าง (✓ ก่อน ใบตามมา)
        ทุกตัวเลขยังมาจาก snapshot ใน Payment เท่านั้น (ดูคอมเมนต์หัวฟังก์ชัน)
      */}
      <div className="min-h-0 flex-1 overflow-auto bg-[#e3e3de]">
        <div className="mx-auto flex min-h-full w-full max-w-[1000px] flex-col items-center justify-center gap-8 px-4 py-8 lg:flex-row lg:gap-20">
          <div className="flex w-full max-w-[380px] flex-col items-center gap-3 text-center lg:items-start lg:text-left">
            <div className="paid-check flex size-16 items-center justify-center rounded-full bg-[var(--color-neutral-900)] text-white">
              <svg viewBox="0 0 24 24" className="size-8" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
            </div>
            <h1 className="display text-[28px] leading-tight">
              {t("bill.paidAmount", { amount: formatMoney(payment.grandTotal, currency) })}
            </h1>
            <p className="text-[14px] text-[var(--color-neutral-700)] tabular-nums">
              {displayBillNumber(payment.branch.code, orderNumbers)} · {t(paymentMethodKey(payment.method))}
            </p>

            {/* เงินทอน = ตัวเลขที่แคชเชียร์ต้องนับจริง จึงใหญ่บนจอ ไม่ใช่แค่บนใบ */}
            {payment.receivedAmount !== null ? (
              <div className="mt-1 flex w-full flex-col items-center rounded-[var(--radius-lg)] bg-white/70 px-5 py-3 lg:items-start">
                <span className="kicker">{t("bill.change")}</span>
                <span className="display text-[32px] tabular-nums">{formatMoney(payment.changeAmount ?? 0, currency)}</span>
              </div>
            ) : null}

            {payment.method === "QR" ? (
              <p role="status" className="alert w-full text-left">
                {t(payment.demoPayRequest ? "bill.demoBankNotice" : "bill.qrDemoNotice")}
              </p>
            ) : null}

            {/* ปุ่มใบเสร็จมาก่อน — ลำดับจริงหลังรับเงินคือ "ยื่นใบให้ลูกค้า" แล้วค่อยไปโต๊ะถัดไป */}
            <div className="mt-2 flex w-full flex-wrap justify-center gap-2 lg:justify-start">
              {receipt.payment.receipt ? (
                <Link href={`/pos/receipt/${receipt.payment.receipt.id}`} className="btn btn-primary display h-12 px-6">
                  {t("bill.receiptButton")}
                </Link>
              ) : null}
              <Link href="/pos" className="btn btn-secondary h-12 px-5">
                {t("bill.backToMap")}
              </Link>
              {/* ซื้อกลับกลับไปที่แถบคิว (base = /pos/counter) — ป้าย "เปิดโต๊ะนี้อีกครั้ง" ผิดช่องทาง */}
              <Link href={base} className="btn btn-secondary h-12 px-5">
                {showsInTableMap(payment.serviceSession.salePoint.kind)
                  ? t("bill.reopenTable")
                  : t("pos.receipt.takeawayQueue")}
              </Link>
            </div>
          </div>

          {/* ── ใบเสร็จกระดาษ (หน้าตาใบที่พิมพ์ ย่อให้อ่านบนจอ) ── */}
          <article className="bill-paper bill-paper-late w-full max-w-[330px] flex-none bg-white px-5 pt-6 pb-8 text-[13px] leading-snug">
            <header className="flex flex-col items-center gap-0.5 text-center">
              <BrandLogo className="mb-1 w-[62%] max-w-[210px]" />
                  <span className="text-[13px] font-semibold">{tenantName}</span>
              <span className="text-[12px] text-[var(--color-neutral-600)]">{payment.branch.name}</span>
            </header>
            <p className="display mt-3 border-y border-[var(--color-neutral-300)] py-1.5 text-center text-[13px]">
              {t("bill.billHeading", { name: tableName })}
            </p>
            <dl className="flex flex-col gap-0.5 border-b border-dashed border-[var(--color-neutral-300)] py-2.5 text-[12px]">
              <PaperMeta label={t("receipt.billNumber")} value={displayBillNumber(payment.branch.code, orderNumbers)} />
              {receipt.payment.receipt ? (
                <PaperMeta label={t("receipt.receiptNumber")} value={receipt.payment.receipt.number} />
              ) : null}
              <PaperMeta label={t("receipt.date")} value={formatPaidAt(payment.paidAt, payment.branch.timezone)} />
              {payment.paidByStaff ? <PaperMeta label={t("receipt.staff")} value={payment.paidByStaff.name} /> : null}
            </dl>

            <ul className="flex flex-col gap-2 py-3">
              {lines.map((line) => (
                <li key={line.id} className="flex flex-col">
                  <div className="flex items-baseline justify-between gap-3">
                    <span>
                      <b className="mr-1 tabular-nums">{line.quantity}×</b>
                      {names.item(line.menuItemId, line.name)}
                    </span>
                    <span className="whitespace-nowrap tabular-nums">{formatMoney(line.lineTotal, currency)}</span>
                  </div>
                  {line.modifiers.length > 0 ? (
                    <span className="pl-6 text-[11px] text-[var(--color-neutral-600)]">
                      {line.modifierRefs.map((modifier) => names.modifier(modifier.modifierId, modifier.name)).join(" · ")}
                    </span>
                  ) : null}
                  <PromoLineNote
                    name={line.promotionName}
                    amount={line.promotionDiscount}
                    currency={currency}
                    className="pl-6 text-[11px] text-[var(--color-neutral-600)]"
                  />
                  <span className="pl-6 text-[11px] text-[var(--color-neutral-600)] tabular-nums">
                    {line.quantity} × {formatMoney(line.unitPrice, currency)}
                  </span>
                </li>
              ))}
            </ul>

            <dl className="flex flex-col gap-0.5 border-t border-dashed border-[var(--color-neutral-300)] py-2.5 text-[12px]">
              {receipt.promotionTotal > 0 ? (
                <PaperMeta label={t("bill.promotionTotal")} value={formatMoneyDelta(-receipt.promotionTotal, currency)} />
              ) : null}
              <PaperMeta label={t("bill.subtotal")} value={formatMoney(payment.subtotal, currency)} />
              {payment.discountAmount > 0 ? (
                <PaperMeta label={t("bill.discount")} value={`-${formatMoney(payment.discountAmount, currency)}`} />
              ) : null}
              {payment.serviceChargeBp > 0 ? (
                <PaperMeta
                  label={t("bill.serviceCharge", { pct: formatBp(payment.serviceChargeBp) })}
                  value={formatMoney(payment.serviceChargeAmount, currency)}
                />
              ) : null}
              {/* ราคารวม VAT แล้ว = ไม่แสดงบรรทัด VAT บนจอ (ใบกำกับภาษีไทยยังแสดงตามกฎหมายใน receipt-document) */}
              {payment.pricesIncludeVat ? null : (
                <PaperMeta
                  label={t("bill.vat", { pct: formatBp(payment.vatRateBp) })}
                  value={formatMoney(payment.vatAmount, currency)}
                />
              )}
            </dl>

            <div className="flex items-baseline justify-between gap-3 border-y-[3px] border-double border-[var(--color-neutral-900)] py-2">
              <span className="display text-[14px]">{t("bill.grandTotal")}</span>
              <span className="display text-[18px] tabular-nums">{formatMoney(payment.grandTotal, currency)}</span>
            </div>

            <dl className="flex flex-col gap-0.5 border-b border-dashed border-[var(--color-neutral-300)] py-2.5 text-[12px]">
              <PaperMeta label={t("bill.paidBy")} value={t(paymentMethodKey(payment.method))} />
              {payment.receivedAmount !== null ? (
                <>
                  <PaperMeta label={t("bill.cashReceived")} value={formatMoney(payment.receivedAmount, currency)} />
                  <PaperMeta label={t("bill.change")} value={formatMoney(payment.changeAmount ?? 0, currency)} />
                </>
              ) : null}
            </dl>
            <p className="pt-3 text-center text-[12px]">{t("receipt.defaultFooter")}</p>
          </article>
        </div>
      </div>
    </main>
  );
}

/**
 * เวลาที่รับเงินตามเวลาของสาขา
 *
 * ใช้ Intl ได้ที่นี่ (ต่างจาก lib/money.ts ที่ห้าม) เพราะสตริงนี้ถูก render
 * บน server ที่เดียวแล้วส่งเป็น HTML ไม่มีการ render ซ้ำฝั่ง client จึงไม่มีทาง
 * เกิด hydration mismatch — และการระบุ timeZone ตรง ๆ ทำให้ผลลัพธ์ไม่ขึ้นกับ
 * เครื่องที่รัน (server ที่ตั้งเป็น UTC ต้องแสดงเวลาไทยให้ถูก)
 */
/** เวลา HH:MM ตามเวลาร้าน — render บน server เท่านั้น (เหตุผลเดียวกับ formatPaidAt ด้านล่าง) */
function formatClock(at: Date, timezone: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit" }).format(at);
}

function formatPaidAt(paidAt: Date, timezone: string): string {
  return formatStaffDateTime(paidAt, timezone);
}

/** แถว "ป้าย ... ค่า" บนหัวกระดาษบิล */
function PaperMeta({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-[var(--color-neutral-600)]">{label}</dt>
      <dd className="text-right tabular-nums">{value}</dd>
    </div>
  );
}

function Row({
  label,
  value,
  muted = false,
  accent = false,
}: {
  label: string;
  value: string;
  muted?: boolean;
  accent?: boolean;
}) {
  return (
    <div
      className={`flex items-baseline justify-between gap-3 ${
        muted ? "text-[var(--color-neutral-600)]" : ""
      } ${accent ? "text-[var(--color-accent-700)]" : ""}`}
    >
      <span className={muted ? "text-[13px]" : ""}>{label}</span>
      <span className={`tabular-nums ${muted ? "text-[13px]" : "display text-[16px]"}`}>
        {value}
      </span>
    </div>
  );
}

function EmptyState({
  title,
  detail,
  href,
  backLabel,
}: {
  title: string;
  detail: string;
  href: string;
  backLabel: string;
}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-10 text-center">
      <p className="display text-[28px]">{title}</p>
      <p className="text-[var(--color-neutral-700)]">{detail}</p>
      <Link href={href} className="btn btn-secondary mt-2 h-11">
        {backLabel}
      </Link>
    </div>
  );
}

