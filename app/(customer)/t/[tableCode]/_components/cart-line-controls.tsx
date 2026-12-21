"use client";

import { useT } from "@/components/i18n-provider";
import { useActionState } from "react";

import { setCartLineQuantityAction } from "../actions";
import { IDLE_FORM_STATE, type FormState } from "@/lib/form-state";
import { SubmitButton } from "@/components/submit-button";

/**
 * ปุ่มเพิ่ม/ลด/ลบ ของหนึ่งบรรทัดในตะกร้า (บทที่ 7)
 *
 * ทุกปุ่มเป็น <form> ของตัวเองที่ยิง Server Action ตัวเดียวกัน ต่างกันแค่ค่า
 * quantity ที่ส่งไป (0 = ลบบรรทัดนั้น) ทำแบบนี้เพื่อให้ยังกดได้แม้ JS ยังโหลด
 * ไม่เสร็จ — ลูกค้าบนเน็ตมือถืออ่อน ๆ กดได้ทันทีที่ HTML มาถึง
 *
 * จำนวนจริงอยู่ใน DB ฝั่ง server เท่านั้น component นี้ไม่มี state ของตัวเอง
 * เลยไม่มีทางที่ตัวเลขบนจอกับตัวเลขในบิลจะไม่ตรงกัน
 */
export function CartLineControls({
  tableCode,
  orderItemId,
  quantity,
}: {
  tableCode: string;
  orderItemId: string;
  quantity: number;
}) {
  const { t } = useT();
  const [state, formAction] = useActionState<FormState, FormData>(
    setCartLineQuantityAction,
    IDLE_FORM_STATE,
  );

  // pill เดียว − จำนวน + (2026-12-21 · รีวิวมือถือ: คำ "Xóa" ไม่บอกว่าลบทั้งบรรทัดหรือหนึ่งชิ้น)
  // จำนวน 1 = ไอคอนถังขยะ (ลบทั้งบรรทัด) · เครื่องหมายวาดเป็น SVG — ฟอนต์หลักไม่มี "−"
  const stepButton = "flex size-9 items-center justify-center rounded-full text-neutral-800 active:bg-neutral-100 disabled:opacity-35";

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center rounded-full border border-neutral-300 bg-white">
        <form action={formAction}>
          <input type="hidden" name="tableCode" value={tableCode} />
          <input type="hidden" name="orderItemId" value={orderItemId} />
          <input type="hidden" name="quantity" value={quantity - 1} />
          <SubmitButton
            pendingLabel="…"
            className={stepButton}
            label={quantity === 1 ? t("common.remove") : t("item.decrease")}
          >
            {quantity === 1 ? <TrashIcon /> : <StepIcon plus={false} />}
          </SubmitButton>
        </form>

        <span className="w-6 text-center text-[15px] font-bold tabular-nums">{quantity}</span>

        <form action={formAction}>
          <input type="hidden" name="tableCode" value={tableCode} />
          <input type="hidden" name="orderItemId" value={orderItemId} />
          <input type="hidden" name="quantity" value={quantity + 1} />
          <SubmitButton pendingLabel="…" className={stepButton} disabled={quantity >= 99} label={t("item.increase")}>
            <StepIcon plus />
          </SubmitButton>
        </form>
      </div>

      {state.status === "error" ? (
        <p role="alert" className="text-xs text-red-700">
          {t(state.messageKey, state.params)}
        </p>
      ) : null}
    </div>
  );
}

function StepIcon({ plus }: { plus: boolean }) {
  return (
    <svg aria-hidden viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round">
      <path d="M4 10h12" />
      {plus ? <path d="M10 4v12" /> : null}
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg aria-hidden viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <path d="M3.5 5.5h13M8 5.5V4h4v1.5M5 5.5l.8 10.2c.1.8.7 1.3 1.5 1.3h5.4c.8 0 1.4-.5 1.5-1.3L15 5.5M8.5 8.5v5.5M11.5 8.5v5.5" />
    </svg>
  );
}
