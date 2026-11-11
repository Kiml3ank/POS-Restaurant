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
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <span className="block font-semibold">{t("demobank.cantPay")}</span>
          {t(state.errorKey)}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="h-14 rounded-2xl bg-indigo-600 text-lg font-semibold text-white shadow-sm active:bg-indigo-700 disabled:opacity-60"
      >
        {pending ? t("demobank.paying") : label}
      </button>
    </form>
  );
}
