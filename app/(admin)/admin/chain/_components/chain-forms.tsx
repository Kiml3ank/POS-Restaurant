"use client";

import { useActionState } from "react";

import { useT } from "@/components/i18n-provider";
import { SubmitButton } from "@/components/submit-button";
import type { Currency } from "@/lib/generated/prisma/enums";
import { IDLE_FORM_STATE, type FormState } from "@/lib/form-state";
import { CURRENCIES } from "@/lib/money";

import { createBranchAction, switchBranchAction } from "../../actions";

/**
 * ฟอร์มของหน้าเชน (ก้อนเชน) — ปุ่มสลับสาขา + ฟอร์มเพิ่มสาขา
 *
 * ปุ่มสลับเป็นฟอร์มเล็กต่อสาขา ไม่ใช่ลิงก์ เพราะการสลับ **ออก session ใบใหม่** (เขียน DB + cookie)
 * ซึ่งห้ามเกิดจาก GET — ลิงก์ที่ถูก prefetch จะสลับสาขาให้เองโดยไม่มีใครกด
 */

function ErrorMessage({ state }: { state: FormState }) {
  const { t } = useT();

  return state.status === "error" ? (
    <p role="alert" className="alert">
      {t(state.messageKey, state.params)}
    </p>
  ) : null;
}

export function SwitchBranchForm({ branchId }: { branchId: string }) {
  const { t } = useT();
  const [state, formAction] = useActionState<FormState, FormData>(switchBranchAction, IDLE_FORM_STATE);

  return (
    <form action={formAction} className="flex flex-col items-end gap-2">
      <input type="hidden" name="branchId" value={branchId} />
      <SubmitButton
        pendingLabel={t("admin.chain.switching")}
        className="btn btn-secondary h-10 text-[14px] whitespace-nowrap"
      >
        {t("admin.chain.switch")}
      </SubmitButton>
      <ErrorMessage state={state} />
    </form>
  );
}

export function CreateBranchForm({
  defaultCurrency,
  defaultTimezone,
}: {
  defaultCurrency: Currency;
  defaultTimezone: string;
}) {
  const { t } = useT();
  const [state, formAction] = useActionState<FormState, FormData>(createBranchAction, IDLE_FORM_STATE);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1 sm:col-span-2">
          <span className="kicker">{t("admin.chain.name")}</span>
          <input name="name" type="text" required maxLength={120} className="input h-12" />
        </label>

        <label className="flex flex-col gap-1">
          <span className="kicker">{t("admin.chain.code")}</span>
          <input
            name="code"
            type="text"
            required
            maxLength={10}
            autoCapitalize="characters"
            className="input h-12 uppercase"
          />
          <span className="kicker">{t("admin.chain.codeHint")}</span>
        </label>

        <label className="flex flex-col gap-1">
          <span className="kicker">{t("admin.chain.currency")}</span>
          <select name="currency" defaultValue={defaultCurrency} className="input h-12">
            {(Object.keys(CURRENCIES) as Currency[]).map((currency) => (
              <option key={currency} value={currency}>
                {currency}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 sm:col-span-2">
          <span className="kicker">{t("admin.chain.timezone")}</span>
          <input
            name="timezone"
            type="text"
            required
            defaultValue={defaultTimezone}
            className="input h-12"
          />
        </label>
      </div>

      <ErrorMessage state={state} />

      <SubmitButton pendingLabel={t("common.saving")} className="btn btn-primary h-12">
        {t("admin.chain.create")}
      </SubmitButton>
    </form>
  );
}
