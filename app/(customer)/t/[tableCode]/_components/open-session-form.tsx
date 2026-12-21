"use client";

import { useT } from "@/components/i18n-provider";
import { useActionState } from "react";

import { openTableSessionAction } from "../actions";
import { IDLE_FORM_STATE, type FormState } from "@/lib/form-state";
import { SubmitButton } from "@/components/submit-button";

/**
 * หน้าจอแรกที่ลูกค้าเห็นหลังสแกน QR (บทที่ 5)
 *
 * ต้องมีขั้นนี้คั่นก่อนเข้าเมนู เพราะ tableCode ใน QR ไม่มีวันหมดอายุ
 * แต่ "รอบโต๊ะ" มี — การกดปุ่มนี้คือจุดที่ระบบออก ServiceSession + cookie ให้
 * (เปิดรอบจาก GET ไม่ได้ — ต้องเป็นการกดของคน) · ไม่ถามจำนวนลูกค้าแล้ว (ผู้ใช้สั่งตัดออก 2026-09-26) — คอลัมน์ `pax` ยังอยู่ในฐานเป็น 1 เสมอ บิลเก่ายังอ่านได้
 */

export function OpenSessionForm({
  tableCode,
  tableName,
}: {
  tableCode: string;
  tableName: string;
}) {
  const { t } = useT();
  const [state, formAction] = useActionState<FormState, FormData>(
    openTableSessionAction,
    IDLE_FORM_STATE,
  );

  return (
    <form action={formAction} className="flex flex-col gap-5">
      <input type="hidden" name="tableCode" value={tableCode} />



      {state.status === "error" ? (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {t(state.messageKey, state.params)}
        </p>
      ) : null}

      <SubmitButton
        pendingLabel={t("common.openingTable")}
        className="h-14 rounded-full bg-neutral-900 px-6 text-center text-lg font-semibold text-white shadow-[0_14px_28px_-14px_rgba(0,0,0,0.6)]"
      >
        {t("customer.open.submit")}
      </SubmitButton>

      <p className="text-center text-xs text-neutral-500">{t("customer.open.joinHint", { name: tableName })}</p>
    </form>
  );
}
