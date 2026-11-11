"use client";

import { useT } from "@/components/i18n-provider";
import { useActionState, useEffect, useId, useState } from "react";
import { useFormStatus } from "react-dom";

import { SubmitButton } from "@/components/submit-button";
import { IDLE_FORM_STATE, type FormState } from "@/lib/form-state";
import type { Currency } from "@/lib/generated/prisma/enums";
import { formatAmount, formatMoney, minorUnitsPerMajor, parseMoneyInput } from "@/lib/money";
import { paymentMethodKey } from "@/lib/payment-method";
import type { DemoPayPanel } from "@/lib/server/demo-bank";

import { createDemoPayAction, takePaymentAction } from "../actions";
import { STAFF_MEAL_PENDING_EVENT } from "./staff-meal-panel";

/**
 * ส่วนรับเงินของหน้าคิดเงิน (บทที่ 11 — โหมดสาธิต)
 *
 * ── สิ่งที่หน้าจอนี้ส่งไปให้ server มีแค่สองอย่าง ────────────────────────
 * "วิธีจ่าย" กับ "รับเงินสดมาเท่าไหร่" — **ยอดที่ต้องจ่ายไม่ได้ส่งไปเป็นข้อมูล**
 * (ที่ส่งไปด้วยคือ expectedTotal ซึ่ง server ใช้แค่เทียบว่าบิลเปลี่ยนไปหรือยัง
 * ไม่ได้ใช้เป็นยอด) ยอดจริงคิดใหม่ฝั่ง server ทุกครั้ง — ดู lib/server/payment.ts
 *
 * ── เงินทอนคิดสองที่โดยตั้งใจ ────────────────────────────────────────────
 * ที่นี่คิดเพื่อ "โชว์สด ๆ ระหว่างพิมพ์" ให้แคชเชียร์นับเงินทอนได้ก่อนกดยืนยัน
 * ส่วนตัวเลขที่บันทึกลง DB คิดใหม่ฝั่ง server เสมอ สองที่นี้ใช้สูตรเดียวกัน
 * (ลบจำนวนเต็มล้วน) และ **ห้ามเอาค่าจากที่นี่ไปเขียนลง DB**
 */
export function PaymentPanel({
  tableId,
  sessionId,
  currency,
  grandTotal,
  canTake,
  demoPay = null,
}: {
  tableId: string;
  /** บิลใบไหน — จำเป็นเฉพาะจุดขายที่มีหลายบิลเปิดพร้อมกัน (เคาน์เตอร์ซื้อกลับ) */
  sessionId?: string;
  currency: Currency;
  grandTotal: number;
  /** false = ตำแหน่งนี้กดรับเงินไม่ได้ (ตัวกันจริงอยู่ฝั่ง server อีกชั้น) */
  canTake: boolean;
  /** QR ธนาคารสาธิต (2026-11-07) — มีค่า = เพิ่งกดสร้าง QR (หน้าโหลดใหม่จาก `?qr=`) จึงเปิดแท็บ QR ไว้ */
  demoPay?: DemoPayPanel | null;
}) {
  const { t } = useT();
  const [state, formAction] = useActionState<FormState, FormData>(
    takePaymentAction,
    IDLE_FORM_STATE,
  );

  const [method, setMethod] = useState<"CASH" | "QR">(demoPay ? "QR" : "CASH");
  const [cashText, setCashText] = useState("");
  const cashFieldId = useId();
  /** เลือกชื่อพนักงานในแผงมื้อพนักงานไว้แต่ยังไม่ได้กดลด — ดู `data-staff-meal-pending` ใน staff-meal-panel.tsx */
  const [mealPending, setMealPending] = useState(false);

  // แคชเชียร์ไปแก้ที่แผงมื้อพนักงานแล้ว (กดลด/เลิกเลือก) → เก็บคำเตือนเก่า · ยังค้างอยู่จริงก็ขึ้นใหม่ตอนกดรับเงิน
  useEffect(() => {
    const hide = () => setMealPending(false);

    window.addEventListener(STAFF_MEAL_PENDING_EVENT, hide);
    return () => window.removeEventListener(STAFF_MEAL_PENDING_EVENT, hide);
  }, []);

  const received = parseMoneyInput(cashText, currency);
  const change = received === null ? null : received - grandTotal;

  if (!canTake) {
    return (
      <p className="alert" role="status">
        {t("error.cannot_take_payment")}
      </p>
    );
  }

  return (
    <form
      action={formAction}
      /*
        กันรับเงินเต็มราคาทั้งที่แคชเชียร์เลือกชื่อคนกินไว้แล้ว (แค่ยังไม่ได้กดปุ่มลด)
        — เป็นด่านของหน้าจอเท่านั้น: ยอดจริงยังคิดใหม่ฝั่ง server จากธงที่บันทึกแล้วเหมือนเดิม
      */
      onSubmit={(event) => {
        const pending = document.querySelector('[data-staff-meal-pending="true"]') !== null;

        setMealPending(pending);
        if (pending) {
          event.preventDefault();
        }
      }}
      className="flex flex-col gap-3"
    >
      <input type="hidden" name="tableId" value={tableId} />
            <input type="hidden" name="sessionId" value={sessionId ?? ""} />
      <input type="hidden" name="method" value={method} />
      <input type="hidden" name="expectedTotal" value={grandTotal} />
      {/*
        ส่งเป็นจำนวนเต็มหน่วยย่อยที่แปลงแล้ว ไม่ใช่ข้อความที่พนักงานพิมพ์
        — การแปลงเกิดที่ parseMoneyInput() ที่เดียว (lib/money.ts)
        และ server ตรวจซ้ำอีกรอบว่าเงินพอไหมก่อนปิดบิล
      */}
      {method === "CASH" && received !== null ? (
        <input type="hidden" name="receivedAmount" value={received} />
      ) : null}

      {/* ── เลือกวิธีจ่าย ─────────────────────────────────────────────── */}
      {/*
        ห้ามใส่ utility ที่ชนกับคลาสของ design system ตรงนี้ (`grid`, `hidden`, ฯลฯ)
        — `.pos-skin .ink-row` มี specificity 0-2-0 ซึ่งชนะ utility คลาสเดียวเสมอ
        แล้วจะได้ layout ที่ไม่ตรงกับคลาสที่เขียนไว้โดยไม่มีอะไรฟ้อง
        (กับดักเดียวกับใน archive/report/2026-08-22-responsive-screens.md §3.1)
        ที่นี่จึงแบ่งครึ่งด้วย flex-1 ที่ลูกแทน
      */}
      <div className="ink-row" role="group" aria-label={t("bill.paymentMethod")}>
        <MethodButton
          label={t(paymentMethodKey("CASH"))}
          active={method === "CASH"}
          onSelect={() => setMethod("CASH")}
        />
        <MethodButton
          label={t(paymentMethodKey("QR"))}
          active={method === "QR"}
          onSelect={() => setMethod("QR")}
        />
      </div>

      {method === "CASH" ? (
        <div className="flex flex-col gap-2">
          <label htmlFor={cashFieldId} className="kicker">
            {t("bill.cashReceived")}
          </label>
          <input
            id={cashFieldId}
            /*
              inputMode="decimal" ไม่ใช่ type="number" — type="number" บนมือถือ
              ยังโชว์ลูกศรขึ้นลงและกินค่าที่พิมพ์ผิดรูปแบบทิ้งเงียบ ๆ ที่นี่ต้องการ
              ให้ค่าที่พิมพ์อยู่ในช่องเสมอ แล้วเราตีความเองด้วย parseMoneyInput()
            */
            inputMode="decimal"
            autoComplete="off"
            value={cashText}
            onChange={(event) => setCashText(event.target.value)}
            placeholder={formatAmount(grandTotal, currency)}
            className="input display h-14 text-right text-[22px] tabular-nums"
          />

          <div className="flex flex-wrap gap-2">
            {quickAmounts(grandTotal, currency).map((amount) => (
              <button
                key={amount}
                type="button"
                onClick={() => setCashText(formatAmount(amount, currency))}
                className="btn btn-secondary h-10 px-3 text-[13px] tabular-nums"
              >
                {formatMoney(amount, currency)}
              </button>
            ))}
          </div>

          {/* เงินทอนต้องใหญ่และอ่านได้จากระยะที่ลูกค้ายืนอยู่ — เป็นตัวเลขที่ทั้งสองฝ่ายต้องเห็นตรงกัน */}
          <div className="flex items-baseline justify-between gap-3 border-t border-[var(--color-line)] pt-3">
            <span className="kicker">{t("bill.change")}</span>
            <span className="display text-[26px] tabular-nums">
              {change === null ? "—" : change < 0 ? t("bill.notEnough") : formatMoney(change, currency)}
            </span>
          </div>
        </div>
      ) : (
        <DemoPayBox demoPay={demoPay} currency={currency} />
      )}

      {mealPending ? (
        <p role="alert" className="alert">
          {t("meal.notApplied")}
        </p>
      ) : null}

      {state.status === "error" ? (
        <p role="alert" className="alert">
          {t(state.messageKey, state.params)}
        </p>
      ) : null}

      <SubmitButton
        pendingLabel={t("bill.closing")}
        className="btn btn-primary btn-block display h-14 text-[17px]"
        disabled={method === "CASH" && (received === null || received < grandTotal)}
      >
        {t("bill.confirmPayment", { total: formatMoney(grandTotal, currency) })}
      </SubmitButton>
    </form>
  );
}

function MethodButton({
  label,
  active,
  onSelect,
}: {
  label: string;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={active}
      className={`btn display h-12 flex-1 text-[15px] ${active ? "is-active" : "btn-secondary"}`}
    >
      {label}
    </button>
  );
}

/**
 * กล่อง QR ของ "ธนาคารสาธิต" (feedback อาจารย์ 2026-11-07 ข้อ 8 · `lib/server/demo-bank.ts`)
 *
 * ยังไม่สร้าง → ปุ่ม "Tạo mã QR" (`formAction` ในฟอร์มรับเงินเดียวกัน — ยอดคิดฝั่ง server ไม่ส่งจากจอ)
 * สร้างแล้ว → QR **สแกนได้จริง** ชี้ `/pay/<token>` ของระบบเอง (ไม่ใช่ธนาคารจริง ไม่มีเงินจริง)
 * ลูกค้าจ่ายบนมือถือ → event `payment.completed` → หน้านี้โหลดใหม่แล้วไปหน้าสรุปเอง
 * · SVG มาจาก `qrcode` ฝั่ง server (ข้อความ URL ของเราเอง) จึงฝังด้วย dangerouslySetInnerHTML ได้
 * · ปุ่ม "ยืนยัน" ด้านล่างยังอยู่ — สำรองกรณีลูกค้าจ่ายช่องทางอื่น
 */
function DemoPayBox({ demoPay, currency }: { demoPay: DemoPayPanel | null; currency: Currency }) {
  const { t } = useT();

  if (demoPay?.status === "ready") {
    return (
      <div className="flex flex-col items-center gap-3 border border-dashed border-[var(--color-line)] p-5 text-center">
        <span className="tag tag-accent">{t("bill.qrDemoBankTag")}</span>
        <div
          role="img"
          aria-label={t("bill.qrDemoBankTag")}
          className="size-48 rounded-[var(--radius-sm)] bg-white p-2 [&>svg]:size-full"
          dangerouslySetInnerHTML={{ __html: demoPay.svg }}
        />
        <p className="display text-[22px] tabular-nums">{formatMoney(demoPay.amount, currency)}</p>
        <p className="text-[14px]" role="status">
          {t("bill.qrWaiting")}
        </p>
        <p className="text-[13px] text-[var(--color-neutral-700)]">{t("bill.qrDemoBankHint")}</p>
        {/* ใบพิมพ์อยู่ใน BillScreen (print:flex) — ปุ่มนี้แค่สั่งพิมพ์ ไม่นับครั้ง (ไม่ใช่ใบเสร็จ) */}
        <button type="button" onClick={() => window.print()} className="btn btn-secondary h-11 w-full text-[14px]">
          {t("bill.printWithQr")}
        </button>
      </div>
    );
  }

  const problem =
    demoPay?.status === "expired"
      ? t("bill.qrExpired")
      : demoPay?.status === "stale"
        ? t("bill.qrStale")
        : demoPay?.status === "error"
          ? t(demoPay.errorKey)
          : null;

  return (
    <div className="flex flex-col items-center gap-3 border border-dashed border-[var(--color-line)] p-5 text-center">
      <span className="tag tag-accent">{t("bill.qrDemoBankTag")}</span>
      {problem ? (
        <p role="alert" className="alert w-full">
          {problem}
        </p>
      ) : null}
      <CreateQrButton />
      <p className="text-[13px] text-[var(--color-neutral-700)]">{t("bill.qrManualHint")}</p>
    </div>
  );
}

function CreateQrButton() {
  const { t } = useT();
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      formAction={createDemoPayAction}
      disabled={pending}
      className="btn btn-secondary display h-12 w-full text-[15px]"
    >
      {pending ? t("bill.qrCreating") : t("bill.qrCreate")}
    </button>
  );
}

/**
 * ปุ่มลัด "ยอดกลม ๆ" ที่ลูกค้ามักยื่นมาให้
 *
 * ขนาดของ "ยอดกลม" ต่างกันตามสกุลเงินมาก (พันบาท กับ แสนดอง คนละสเกล) จึงคิด
 * จากจำนวนหลักของยอดจริงแทนการ hardcode ค่าแบงก์ของประเทศใดประเทศหนึ่ง:
 * ปัดขึ้นเป็นหลักถัดไป แล้วขยับเป็น 5 เท่าและ 10 เท่าของหลักนั้น
 *
 * ทุกขั้นตอนเป็นจำนวนเต็มล้วน (ยกกำลังสิบด้วยการวนคูณ ไม่ใช่ Math.pow ที่คืน float)
 * และตัดค่าที่ซ้ำ/เท่ากับยอดพอดีออก เพราะปุ่ม "พอดี" มีอยู่แล้วเป็นปุ่มแรก
 */
function quickAmounts(grandTotal: number, currency: Currency): number[] {
  if (grandTotal <= 0) {
    return [];
  }

  const perMajor = minorUnitsPerMajor(currency);
  const major = Math.floor(grandTotal / perMajor);
  const digits = String(Math.max(major, 1)).length;

  let step = 1;
  for (let index = 0; index < Math.max(digits - 2, 0); index += 1) {
    step *= 10;
  }

  const roundUpTo = (unit: number) => {
    const size = unit * perMajor;
    const remainder = grandTotal % size;

    return remainder === 0 ? grandTotal : grandTotal + (size - remainder);
  };

  const candidates = [grandTotal, roundUpTo(step), roundUpTo(step * 5), roundUpTo(step * 10)];

  return [...new Set(candidates)].sort((a, b) => a - b).slice(0, 4);
}
