"use client";

import { useActionState } from "react";

import { useT } from "@/components/i18n-provider";
import type { MessageKey } from "@/lib/i18n/vi";

import { payDemoAction } from "./actions";

/** ปุ่มจ่ายของธนาคารสาธิต — กันกดซ้ำด้วย pending (server กันซ้ำอีกชั้นใน payDemoRequest/takePayment) */
export function PayButton({ token, label }: { token: string; label: string }) {
  const { t } = useT();
  const [state, formAction, pending] = useActionState<{ errorKey: MessageKey | null }>(
    payDemoAction.bind(null, token),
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
