"use client";

import { useActionState } from "react";

import { useT } from "@/components/i18n-provider";
import { SubmitButton } from "@/components/submit-button";
import { IDLE_FORM_STATE, type FormState } from "@/lib/form-state";

import { serveOrderAction } from "../actions";

/** ปุ่ม "Đã phục vụ" ของการ์ดหนึ่งออร์เดอร์ — กันกดซ้ำด้วย SubmitButton + server (แตะเฉพาะรายการที่ยัง READY) */
export function ServeOrderButton({ orderId }: { orderId: string }) {
  const { t } = useT();
  const [state, formAction] = useActionState<FormState, FormData>(serveOrderAction, IDLE_FORM_STATE);

  return (
    <form action={formAction} className="flex flex-col gap-2">
      <input type="hidden" name="orderId" value={orderId} />
      {state.status === "error" ? (
        <p role="alert" className="alert">
          {t(state.messageKey, state.params)}
        </p>
      ) : null}
      <SubmitButton pendingLabel={t("common.saving")} className="btn btn-primary btn-block display h-14 text-[17px]">
        {t("serve.served")}
      </SubmitButton>
    </form>
  );
}
