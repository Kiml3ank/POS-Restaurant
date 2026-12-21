import { BrandLogo } from "@/components/brand-logo";
import { PromoLineNote } from "@/components/promo-line-note";
import { formatBp } from "@/lib/bill";
import { intlLocale, type Locale } from "@/lib/i18n/locales";
import { formatMoney, formatMoneyDelta } from "@/lib/money";
import { paymentMethodKey } from "@/lib/payment-method";
import { receiptKindTitleKey } from "@/lib/receipt";
import { displayBillNumber } from "@/lib/order-number";
import { salePointDisplayName, salePointFieldLabel, showsInTableMap } from "@/lib/sale-point";
import { getT } from "@/lib/server/locale";
import type { ReceiptDetail } from "@/lib/server/receipt";

/**
 * ตัวใบเสร็จ / ใบกำกับภาษีอย่างย่อ (บทที่ 12)
 *
 * ── ใช้ร่วมสองเส้นทาง ────────────────────────────────────────────────────
 * `/pos/receipt/[id]` (cookie ของ POS) และ `/admin/receipts/[id]` (cookie หลังร้าน)
 * render ตัวเดียวกันนี้ — **ห้ามก๊อปไปเขียนซ้ำสองที่** ไม่งั้นวันหนึ่งใบที่พิมพ์
 * จากสองจอจะไม่เหมือนกัน ซึ่งเป็นเอกสารคนละใบในสายตาผู้ตรวจสอบ
 * (ท่าเดียวกับ components/item-options-form.tsx ที่ลูกค้ากับ POS ใช้ร่วมกัน)
 *
 * ── ทุกตัวเลขมาจาก snapshot ────────────────────────────────────────────
 * ตัวตนผู้ขายอ่านจาก `receipt.seller*` (ค่า ณ วันที่ออกใบ) **ไม่ใช่จาก Branch/Tenant**
 * ยอดเงินอ่านจาก `payment.*` (ค่า ณ วันที่รับเงิน) **ไม่ใช่ผลบวกของ Order**
 * ร้านเปลี่ยนชื่อ ย้ายที่อยู่ หรือขึ้น VAT แล้ว ใบนี้ต้องพิมพ์ออกมาเหมือนเดิมเป๊ะ
 *
 * ── ความกว้าง 80mm ─────────────────────────────────────────────────────
 * บนจอแสดงเป็นกระดาษกว้างเท่ากับที่จะออกจริง ตอนพิมพ์ `@media print` ใน
 * globals.css จะซ่อนทุกอย่างที่ไม่ใช่ `.receipt-doc` แล้วปลดเชลล์ `h-dvh
 * overflow-hidden` ของ route group ออก — **ไม่มีเลย์เอาต์สองชุด** ชุดเดียว
 * เปลี่ยนพฤติกรรมตอนพิมพ์
 *
 * ⚠ รูปแบบเอกสารนี้ไม่ใช่คำแนะนำทางกฎหมาย ต้องให้ผู้สอบบัญชี/สรรพากรตรวจก่อนใช้จริง
 */
export async function ReceiptDocument({
  detail,
  statusQrSvg = null,
}: {
  detail: ReceiptDetail;
  /** QR หน้าสถานะบิล (2026-11-08 · `receiptQrSvg()`) — สแกนแล้วเห็น "Đã thanh toán" จากฐาน · null = ไม่พิมพ์ QR */
  statusQrSvg?: string | null;
}) {
  const { t, locale } = await getT();
  const { receipt, payment, lines, promotionTotal } = detail;
  const currency = payment.currency;
  const isTaxDoc = receipt.kind === "TAX_ABB";

  /**
   * "สำเนา" ตัดสินจาก printCount ที่บันทึกไว้แล้ว ไม่ใช่จากว่ากำลังจะพิมพ์ครั้งที่เท่าไหร่
   * — ใบแรกที่พิมพ์คือต้นฉบับ ทุกใบหลังจากนั้นคือสำเนา และตัวเลขนี้ถูกเพิ่ม
   * ก่อนที่กล่องพิมพ์จะเปิด (ดู components/receipt-print-button.tsx)
   */
  const isCopy = receipt.printCount > 1;
  const isDineIn = showsInTableMap(payment.serviceSession.salePoint.kind);

  const orderNumbers = [...new Set(lines.map((line) => line.orderNumber))];

  return (
    <article className="receipt-doc mx-auto w-full max-w-[302px] bg-white px-4 py-5 text-[var(--color-text)]">
      {/* ── หัวเอกสาร: ตัวตนผู้ขาย ณ วันที่ออกใบ ───────────────────────── */}
      <header className="flex flex-col items-center gap-1 text-center">
        <BrandLogo className="mb-1 w-[70%]" />
        <span className="display text-[14px] leading-tight">{receipt.sellerName}</span>
        <span className="text-[11px] leading-snug">{receipt.sellerBranchName}</span>

        {receipt.sellerAddress ? (
          <span className="text-[11px] leading-snug">{receipt.sellerAddress}</span>
        ) : null}

        {receipt.sellerPhone ? (
          <span className="text-[11px] leading-snug">{t("receipt.phone", { phone: receipt.sellerPhone })}</span>
        ) : null}

        {/* เลขผู้เสียภาษีถูกตัดตั้งแต่ตอนเขียนลงฐานสำหรับสาขานอกไทย (receipt-issue.ts)
            เงื่อนไขตรงนี้จึงเป็นชั้นที่สอง ไม่ใช่ชั้นเดียวที่กันไว้ */}
        {isTaxDoc && receipt.sellerTaxId ? (
          <span className="text-[11px] leading-snug">
            {t("receipt.taxId", { id: receipt.sellerTaxId })}
          </span>
        ) : null}
      </header>

      <div className="my-3 border-t border-dashed border-[var(--color-line)]" />

      <div className="flex flex-col items-center gap-1 text-center">
        <span className="display text-[13px] leading-tight">
          {t(receiptKindTitleKey(receipt.kind))}
        </span>
        {isCopy ? (
          <span className="tag tag-outline text-[11px]">{t("receipt.copy")}</span>
        ) : null}
      </div>

      <div className="my-3 border-t border-dashed border-[var(--color-line)]" />

      {/* ── ข้อมูลใบ ─────────────────────────────────────────────────── */}
      <dl className="flex flex-col gap-1 text-[11px]">
        {/* บรรทัดแรกเป็นเลขบิล (HQ-261110-07) ตัวเดียวกับที่ขึ้นทุกจอ (ผู้ใช้สั่ง 2026-11-10)
            เลขที่ใบเสร็จ (HQ-00000463 · เดินต่อเนื่องไม่รีเซ็ต) ยังพิมพ์อยู่ด้านล่าง
            เพราะหลังร้านค้นใบเสร็จด้วยเลขนี้ */}
        <Line
          label={t("receipt.billNumber")}
          value={displayBillNumber(payment.branch.code, orderNumbers)}
          strong
        />
        <Line
          label={t("receipt.date")}
          value={formatDateTime(payment.paidAt, payment.branch.timezone, locale)}
        />
        {/*
          ป้ายกับค่าต้องเปลี่ยนตามช่องทาง ไม่ใช่เขียน "โต๊ะ" ตายตัว —
          บิลซื้อกลับเคยพิมพ์ออกมาว่า "โต๊ะ: เคาน์เตอร์ซื้อกลับ" ซึ่งผิดสองชั้น
          (เรียกสิ่งที่ไม่ใช่โต๊ะว่าโต๊ะ + บอกชื่อช่องแทนที่จะบอกว่าเป็นบิลของใคร)
        */}
        <Line
          label={salePointFieldLabel(payment.serviceSession.salePoint.kind, t)}
          value={
            isDineIn
              ? payment.serviceSession.salePoint.name
              : salePointDisplayName(payment.serviceSession.salePoint, payment.serviceSession, t)
          }
        />
        {/* บรรทัด "จำนวนลูกค้า" ตัดออก (ผู้ใช้สั่ง 2026-09-26 · ไม่ถามจำนวนลูกค้าแล้ว ค่าในฐานเป็น 1 เสมอ) */}
        {payment.paidByStaff ? <Line label={t("receipt.staff")} value={payment.paidByStaff.name} /> : null}
        <Line label={t("receipt.receiptNumber")} value={receipt.number} />
      </dl>

      <div className="my-3 border-t border-dashed border-[var(--color-line)]" />

      {/* ── รายการ ────────────────────────────────────────────────────
          จำนวน × ราคาต่อหน่วย อยู่ใต้ชื่อ ไม่ใช่คอลัมน์แยก — ที่ความกว้าง 80mm
          สามคอลัมน์ทำให้ชื่อเมนูไทยแตกเป็นสามบรรทัดทุกบรรทัด */}
      <ul className="flex flex-col gap-2">
        {lines.map((line) => (
          <li key={line.id} className="flex items-start justify-between gap-2 text-[11px]">
            <div className="flex min-w-0 flex-col">
              <span className="display text-[12px] leading-tight">{line.name}</span>
              {line.modifiers.length > 0 ? (
                <span className="leading-snug">{line.modifiers.join(" · ")}</span>
              ) : null}
              <span className="tabular-nums">
                {line.quantity} × {formatMoney(line.unitPrice, currency)}
              </span>
              {/* ส่วนลดจาก snapshot ของบรรทัด — พิมพ์ซ้ำได้ผลเดิมแม้โปรถูกแก้/ลบ */}
              <PromoLineNote
                name={line.promotionName ? t("receipt.promotionLine", { name: line.promotionName }) : null}
                amount={line.promotionDiscount}
                currency={currency}
                className="text-[11px]"
              />
            </div>
            <span className="shrink-0 tabular-nums">{formatMoney(line.lineTotal, currency)}</span>
          </li>
        ))}
      </ul>

      <div className="my-3 border-t border-dashed border-[var(--color-line)]" />

      {/* ── ยอดเงิน — ทุกตัวเป็น snapshot ใน Payment ห้ามคิดใหม่ตรงนี้ ──── */}
      <dl className="flex flex-col gap-1 text-[11px]">
        {promotionTotal > 0 ? (
          <Line label={t("receipt.promotionTotal")} value={formatMoneyDelta(-promotionTotal, currency)} />
        ) : null}
        <Line label={t("bill.subtotal")} value={formatMoney(payment.subtotal, currency)} />

        {/*
          ส่วนลดพนักงาน (บทที่ 13) — **ชื่อคนกินอยู่บนเอกสารที่ลูกค้าถือ**
          ไม่ใช่แค่ในฐานข้อมูล เพราะใบเสร็จคือสิ่งที่ผู้ตรวจสอบเห็นก่อน
          และเปอร์เซ็นต์อ่านจาก `discountBp` ที่ snapshot ไว้ ไม่ได้คำนวณย้อนจากตัวเลข
        */}
        {payment.discountAmount > 0 ? (
          <Line
            label={
              payment.staffCustomer
                ? t("bill.staffDiscount", {
                    name: payment.staffCustomer.name,
                    pct: payment.discountBp > 0 ? formatBp(payment.discountBp) : "",
                  }).trim()
                : t("bill.discount")
            }
            value={`-${formatMoney(payment.discountAmount, currency)}`}
          />
        ) : null}

        {payment.serviceChargeBp > 0 ? (
          <Line
            label={t("bill.serviceCharge", { pct: formatBp(payment.serviceChargeBp) })}
            value={formatMoney(payment.serviceChargeAmount, currency)}
          />
        ) : null}

        {/*
          ใบที่ไม่ใช่เอกสารภาษี + VAT บวกเพิ่มจากราคา (สาขาเวียดนาม) → ต้องมีบรรทัด VAT
          ไม่งั้นบรรทัดบนใบ (ค่าอาหาร + เซอร์วิสชาร์จ) บวกกันไม่ได้ยอด "รวมทั้งสิ้น"
          แล้วลูกค้าจะคิดว่าถูกคิดเงินเกิน · เป็นแค่บรรทัดยอดเงินธรรมดา ไม่มีถ้อยคำของ
          ใบกำกับภาษี (มูลค่าก่อน VAT/ข้อความรวม-ไม่รวม) ซึ่งยังเป็นของเอกสารไทยเท่านั้น
          · ถ้า VAT รวมอยู่ในราคาแล้ว บรรทัดบนใบบวกกันได้ยอดอยู่แล้ว จึงไม่ต้องมี
        */}
        {!isTaxDoc && !payment.pricesIncludeVat && payment.vatAmount > 0 ? (
          <Line
            label={t("bill.vat", { pct: formatBp(payment.vatRateBp) })}
            value={formatMoney(payment.vatAmount, currency)}
          />
        ) : null}
      </dl>

      <div className="my-2 border-t border-[var(--color-line)]" />

      <div className="flex items-baseline justify-between gap-2">
        <span className="display text-[13px]">{t("bill.grandTotal")}</span>
        <span className="display text-[18px] tabular-nums">
          {formatMoney(payment.grandTotal, currency)}
        </span>
      </div>

      <div className="my-2 border-t border-[var(--color-line)]" />

      {/*
        ── การแยก VAT บนใบกำกับภาษีอย่างย่อ ─────────────────────────────
        แสดงเฉพาะเอกสารไทย เพราะสาขา LAK/VND ไม่ได้อยู่ใต้ VAT ของไทย
        และคำว่า "มูลค่าสินค้าก่อน VAT" บนใบที่ไม่ใช่เอกสารภาษีจะทำให้เข้าใจผิด

        `pricesIncludeVat` เปลี่ยน **ถ้อยคำ** ไม่ใช่ตัวเลข — ตัวเลขถูกคิดไว้แล้ว
        ตอนรับเงินด้วยสูตรที่ต่างกันสองสูตร (ดู lib/bill.ts) ที่นี่แค่บอกลูกค้าว่า
        VAT ที่เห็นถูกถอดออกมาจากราคา หรือบวกเพิ่มจากราคา
      */}
      {isTaxDoc ? (
        <dl className="flex flex-col gap-1 text-[11px]">
          <Line label={t("bill.netAmount")} value={formatMoney(payment.netAmount, currency)} />
          <Line
            label={t("bill.vat", { pct: formatBp(payment.vatRateBp) })}
            value={formatMoney(payment.vatAmount, currency)}
          />
          <p className="mt-1 leading-snug">
            {t(payment.pricesIncludeVat ? "bill.vatIncluded" : "bill.vatAdded")}
          </p>
        </dl>
      ) : null}

      <div className="my-3 border-t border-dashed border-[var(--color-line)]" />

      {/* ── การชำระเงิน ─────────────────────────────────────────────── */}
      <dl className="flex flex-col gap-1 text-[11px]">
        <Line label={t("bill.paidBy")} value={t(paymentMethodKey(payment.method))} />

        {payment.receivedAmount !== null ? (
          <>
            <Line label={t("bill.cashReceived")} value={formatMoney(payment.receivedAmount, currency)} />
            <Line
              label={t("bill.change")}
              value={formatMoney(payment.changeAmount ?? 0, currency)}
              strong
            />
          </>
        ) : null}
      </dl>

      <div className="my-3 border-t border-dashed border-[var(--color-line)]" />

      {/* ── QR ตรวจสถานะการจ่าย (ผู้ใช้ขอ 2026-11-08: ทุกใบที่พิมพ์ต้องมี QR ที่เช็คได้ว่าจ่ายแล้ว) ── */}
      {statusQrSvg ? (
        <>
          <div className="flex flex-col items-center gap-1 text-center">
            <span className="text-[11px]">{t("receipt.scanStatus")}</span>
            <div className="size-[36mm] bg-white [&>svg]:size-full" dangerouslySetInnerHTML={{ __html: statusQrSvg }} />
          </div>
          <div className="my-3 border-t border-dashed border-[var(--color-line)]" />
        </>
      ) : null}

      <footer className="flex flex-col items-center gap-1 text-center text-[11px]">
        {/*
          ข้อความท้ายใบมาจาก snapshot ของใบนั้น ไม่ใช่จากค่าตั้งปัจจุบันของสาขา —
          ร้านเปลี่ยนข้อความแล้วใบที่ออกไปแล้วต้องพิมพ์ซ้ำได้เหมือนเดิมเป๊ะ
          (เหตุผลเดียวกับชื่อร้าน/ที่อยู่ที่อยู่ในกลุ่ม seller* ทั้งหมด)
          · null = ใบเก่าก่อนมีคอลัมน์นี้ หรือร้านยังไม่ได้ตั้ง → ใช้ข้อความเริ่มต้น
        */}
        <span className="leading-snug whitespace-pre-line">
          {/* ข้อความที่ร้านตั้งเอง = ข้อมูล แสดงตามที่เก็บ ไม่แปล · ค่าเริ่มต้นเท่านั้นที่แปล */}
          {receipt.sellerFooter ?? t("receipt.defaultFooter")}
        </span>
        {/*
          โหมดสาธิตต้องเขียนไว้บนตัวเอกสาร ไม่ใช่แค่บนหน้าจอ — ใบที่พิมพ์ออกมาแล้ว
          จะถูกอ่านโดยคนที่ไม่เคยเห็นหน้าจอนี้ และต้องรู้ได้เองว่ามันไม่ใช่ของจริง
          (ร้านแก้ข้อความนี้ไม่ได้ — มาจากพจนานุกรม ไม่ใช่จากหน้าตั้งค่า)
        */}
        <span className="leading-snug">{t("receipt.demoNotice")}</span>
        {receipt.printCount > 0 ? (
          <span className="leading-snug">{t("receipt.printCount", { count: receipt.printCount })}</span>
        ) : null}
      </footer>
    </article>
  );
}

/** หนึ่งบรรทัด ป้ายซ้าย–ค่าขวา ที่ใช้ซ้ำทั้งใบ */
function Line({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <dt className="shrink-0">{label}</dt>
      <dd className={`text-right tabular-nums ${strong ? "display text-[12px]" : ""}`}>{value}</dd>
    </div>
  );
}

/**
 * วันเวลาตามเวลาของสาขา
 *
 * ใช้ Intl ได้ที่นี่ (ต่างจาก lib/money.ts ที่ห้าม) เพราะสตริงนี้ถูก render บน
 * server ที่เดียวแล้วส่งเป็น HTML — component นี้ไม่มี "use client" จึงไม่มีการ
 * render ซ้ำฝั่ง browser ที่จะทำให้ hydration ไม่ตรง
 */
function formatDateTime(at: Date, timezone: string, locale: Locale): string {
  return new Intl.DateTimeFormat(intlLocale(locale), {
    timeZone: timezone,
    dateStyle: "medium",
    timeStyle: "medium",
  }).format(at);
}
