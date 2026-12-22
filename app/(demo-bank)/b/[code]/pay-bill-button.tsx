"use client";

import { useActionState } from "react";

import { useT } from "@/components/i18n-provider";
import type { MessageKey } from "@/lib/i18n/vi";

import { startBillPaymentAction } from "./actions";

/** ปุ่ม "จ่าย" ของหน้าสถานะบิล → ไปหน้า DemoPay (กันกดซ้ำด้วย pending · server ใช้คำขอเดิมถ้ายอดเท่าเดิม) */
export function PayBillButton({ code, label }: { code: string; label: string }) {
  const { t } = useT();
  const [state, formAction, pending] = useActionState<{ errorKey: MessageKey | null }>(
    startBillPaymentAction.bind(null, code),
    { errorKey: null },
  );

  return (
    <form action={formAction} className="flex flex-col gap-3">
      {state.errorKey ? (
        <p role="alert" className="alert">
          <span className="block font-semibold">{t("demobank.cantPay")}</span>
          {t(state.errorKey)}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="btn btn-primary btn-block"
      >
        {pending ? t("demobank.paying") : label}
      </button>
    </form>
  );
}
