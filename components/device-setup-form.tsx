"use client";

import Link from "next/link";
import { useActionState } from "react";

import { deviceSetupAction } from "@/app/_actions/device";
import { useT } from "@/components/i18n-provider";
import { SubmitButton } from "@/components/submit-button";
import { IDLE_FORM_STATE, type FormState } from "@/lib/form-state";
import type { StaffScreen } from "@/lib/rbac";

/**
 * ฟอร์มตั้งเครื่องให้สาขา (ก้อนเชน · spec §5.2) — ใช้ร่วมกันทั้งสามหน้าล็อกอิน
 *
 * ช่อง PIN เป็น input ธรรมดา ไม่ใช่แป้นของ PinForm โดยตั้งใจ — งานนี้ทำครั้งเดียวต่อเครื่อง
 * โดยเจ้าของ/ผู้จัดการ ไม่ใช่งานที่ต้องกดเร็วทุกกะ
 * **ห้ามก๊อปไฟล์นี้ไปทำอีกใบต่อจอ** — จอที่ต่างกันมีแค่ `screen` ที่ action ใช้พากลับถูกหน้า
 */
export function DeviceSetupForm({
  screen,
  keepHref,
}: {
  screen: StaffScreen;
  /** ลิงก์ "ไม่เปลี่ยน" — null เมื่อเครื่องยังไม่เคยถูกตั้ง (ไม่มีอะไรให้กลับไป) */
  keepHref: string | null;
}) {
  const { t } = useT();
  const [state, formAction] = useActionState<FormState, FormData>(
    deviceSetupAction,
    IDLE_FORM_STATE,
  );

  return (
    <form action={formAction} className="flex w-full flex-col gap-4">
      <input type="hidden" name="screen" value={screen} />

      <label className="flex flex-col gap-1">
        <span className="kicker">{t("device.tenantSlug")}</span>
        <input
          name="tenantSlug"
          type="text"
          required
          autoComplete="off"
          autoCapitalize="none"
          maxLength={40}
          className="input h-14 text-[20px]"
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="kicker">{t("device.branchCode")}</span>
        <input
          name="branchCode"
          type="text"
          required
          autoComplete="off"
          autoCapitalize="characters"
          maxLength={10}
          className="input h-14 text-[20px] uppercase"
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="kicker">{t("device.managerCode")}</span>
        <input
          name="staffCode"
          type="text"
          required
          inputMode="numeric"
          autoComplete="off"
          maxLength={20}
          className="input h-14 text-[20px]"
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="kicker">{t("pin.pin")}</span>
        <input
          name="pin"
          type="password"
          required
          inputMode="numeric"
          autoComplete="off"
          maxLength={6}
          className="input h-14 text-[20px]"
        />
      </label>

      {state.status === "error" ? (
        <p role="alert" className="alert">
          {t(state.messageKey, state.params)}
        </p>
      ) : null}

      <SubmitButton pendingLabel={t("pin.checking")} className="btn btn-primary btn-block h-14 text-lg">
        {t("device.submit")}
      </SubmitButton>

      {keepHref ? (
        <Link href={keepHref} className="kicker text-center underline">
          {t("device.keep")}
        </Link>
      ) : null}
    </form>
  );
}
