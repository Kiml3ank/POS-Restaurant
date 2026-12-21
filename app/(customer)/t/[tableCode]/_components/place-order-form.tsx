"use client";

import { useT } from "@/components/i18n-provider";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";

import type { Currency } from "@/lib/generated/prisma/enums";
import { formatMoney } from "@/lib/money";

import { placeOrderAction } from "../actions";
import { IDLE_FORM_STATE, type FormState } from "@/lib/form-state";
import { SubmitButton } from "@/components/submit-button";

/**
 * ปุ่มส่งออร์เดอร์เข้าครัว (บทที่ 7)
 *
 * ชั้นกันกดซ้ำที่หน้าจอ = ปุ่มปิดตัวเองทันทีที่กด (useFormStatus ใน SubmitButton)
 * ชั้นกันกดซ้ำที่เชื่อถือได้จริง = conditional update DRAFT → PLACED ใน placeOrder()
 * ต้องมีทั้งสองชั้น เพราะชั้นบนกัน "กดรัว" ซึ่งเจอบ่อยสุด ส่วนชั้นล่างกันกรณีที่
 * ไม่ผ่านหน้าจอเราเลย
 */
export function PlaceOrderForm({
  tableCode,
  subtotal,
  itemCount,
  currency,
}: {
  tableCode: string;
  subtotal: number;
  itemCount: number;
  currency: Currency;
}) {
  const { t, tc } = useT();
  // จอโหลดค้างอย่างน้อย 1.4 วินาที (ผู้ใช้ขอจอโหลดตอนยืนยันออร์เดอร์ 2026-12-21) — ส่งเร็วแล้วจอแวบหายดูเหมือนกดไม่ติด
  // `finally` รอก่อนส่งผลต่อ — รวมกรณี redirect ไปหน้าที่สั่งแล้ว (redirect ส่งมาเป็น throw)
  const [state, formAction] = useActionState<FormState, FormData>(async (previous, formData) => {
    const started = Date.now();
    try {
      return await placeOrderAction(previous, formData);
    } finally {
      await new Promise((resolve) => setTimeout(resolve, Math.max(0, 1400 - (Date.now() - started))));
    }
  }, IDLE_FORM_STATE);

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <input type="hidden" name="tableCode" value={tableCode} />

      {state.status === "error" ? (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {t(state.messageKey, state.params)}
        </p>
      ) : null}

      <SubmitButton
        pendingLabel={t("common.sendingToKitchen")}
        disabled={itemCount === 0}
        className="rounded-lg bg-neutral-900 px-4 py-4 text-center text-base font-medium text-white"
      >
        {tc("customer.place.submit", itemCount, { total: formatMoney(subtotal, currency) })}
      </SubmitButton>

      <p className="text-center text-xs text-neutral-500">{t("customer.place.hint")}</p>

      <SendingOverlay />
    </form>
  );
}

/** จอโหลดเต็มจอระหว่างส่ง — ชามมีไอลอย + แถบเดิน (CSS ใน globals.css `.sending-*`) · อ่านสถานะจากฟอร์มแม่ด้วย useFormStatus */
function SendingOverlay() {
  const { pending } = useFormStatus();
  const { t } = useT();

  if (!pending) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="assertive"
      className="sending-overlay fixed inset-0 z-[150] flex flex-col items-center justify-center gap-5 bg-[radial-gradient(circle_at_50%_40%,#ffffff_0%,#f3f1ec_70%,#ebe7df_100%)] px-8 text-center"
    >
      <svg viewBox="0 0 120 120" className="size-36 text-neutral-900" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path className="sending-steam" style={{ animationDelay: "0s" }} d="M44 46c-6-8 6-12 0-20" />
        <path className="sending-steam" style={{ animationDelay: "0.35s" }} d="M60 42c-6-8 6-12 0-20" />
        <path className="sending-steam" style={{ animationDelay: "0.7s" }} d="M76 46c-6-8 6-12 0-20" />
        <g className="sending-bowl">
          <path d="M18 62h84c0 22-18 38-42 38S18 84 18 62z" fill="currentColor" stroke="none" />
          <path d="M44 100h32" />
        </g>
      </svg>
      <div className="flex flex-col gap-1.5">
        <p className="text-[22px] font-bold">{t("customer.place.sendingTitle")}</p>
        <p className="text-sm text-neutral-600">{t("customer.place.sendingBody")}</p>
      </div>
      <div className="h-1.5 w-48 overflow-hidden rounded-full bg-neutral-200">
        <div className="sending-progress h-full rounded-full bg-neutral-900" />
      </div>
    </div>
  );
}
