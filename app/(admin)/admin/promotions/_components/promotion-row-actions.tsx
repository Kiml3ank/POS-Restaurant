"use client";

import { useActionState } from "react";

import { useT } from "@/components/i18n-provider";
import { SubmitButton } from "@/components/submit-button";
import { IDLE_FORM_STATE, type FormState } from "@/lib/form-state";

import { togglePromotionAction } from "../actions";

/** ปุ่มเปิด/ปิดโปรบนแถวรายการ — ส่งค่าตรงข้ามของสถานะปัจจุบัน (server ตรวจสิทธิ์ซ้ำ) */
export function PromotionRowActions({ id, isActive }: { id: string; isActive: boolean }) {
  const { t } = useT();
  const [state, formAction] = useActionState<FormState, FormData>(togglePromotionAction, IDLE_FORM_STATE);

  return (
    <form action={formAction} className="flex items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="isActive" value={isActive ? "false" : "true"} />
      <SubmitButton pendingLabel={t("common.saving")} className="btn btn-secondary h-9 text-[13px]">
        {t(isActive ? "admin.promo.turnOff" : "admin.promo.turnOn")}
      </SubmitButton>
      {state.status === "error" ? (
        <span role="alert" className="alert">
          {t(state.messageKey, state.params)}
        </span>
      ) : null}
    </form>
  );
}
