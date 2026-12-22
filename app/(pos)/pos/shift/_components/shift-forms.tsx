"use client";

import { useActionState, useState } from "react";

import { useT } from "@/components/i18n-provider";
import { SubmitButton } from "@/components/submit-button";
import { IDLE_FORM_STATE, type FormState } from "@/lib/form-state";

import { closeShiftAction, openShiftAction } from "../../actions";

/** เปิดกะ — ช่องเดียวคือเงินทอนตั้งต้นที่นับใส่ลิ้นชักไว้ก่อนเริ่มขาย */
export function OpenShiftForm() {
  const [state, formAction] = useActionState<FormState, FormData>(
    openShiftAction,
    IDLE_FORM_STATE,
  );
  // คุมค่าเอง — React ล้างฟอร์มหลัง action ทุกครั้ง แม้ action คืน error (ดู CloseShiftForm)
  const [openingFloat, setOpeningFloat] = useState("");

  const { t } = useT();

  return (
    <form action={formAction} className="panel flex flex-col gap-3 p-6">
      <label className="flex flex-col gap-1">
        <span className="kicker">{t("pos.shift.openingFloatLabel")}</span>
        <input
          name="openingFloat"
          value={openingFloat}
          onChange={(event) => setOpeningFloat(event.target.value)}
          type="text"
          inputMode="decimal"
          required
          placeholder={t("pos.shift.openingFloatPlaceholder")}
          className="input display h-14 text-[18px]"
        />
      </label>

      {state.status === "error" ? (
        <p role="alert" className="alert">
          {t(state.messageKey, state.params)}
        </p>
      ) : null}

      <SubmitButton
        pendingLabel={t("pos.shift.openPending")}
        className="btn btn-primary h-14 text-base"
      >
        {t("pos.shift.openButton")}
      </SubmitButton>
    </form>
  );
}

/**
 * ปิดกะ — ซ่อนใน <details> เพราะเป็นปุ่มที่กดพลาดแล้วต้องเปิดกะใหม่ทั้งกะ
 * และแสดง "ระบบว่าควรมีเท่าไร" ไว้ข้าง ๆ ช่องกรอกเสมอ
 */
export function CloseShiftForm({
  shiftId,
  expectedLabel,
}: {
  shiftId: string;
  /** ยอดที่ระบบคำนวณ จัดรูปมาแล้วจากฝั่ง server (formatMoney ต้องใช้สกุลของสาขา) */
  expectedLabel: string;
}) {
  const [state, formAction] = useActionState<FormState, FormData>(
    closeShiftAction,
    IDLE_FORM_STATE,
  );
  /**
   * คุมค่าเอง: React ล้างช่องที่ไม่ได้คุมหลัง action เสมอ แม้คืน error — นับเงินไม่ตรงแล้วลืมหมายเหตุ
   * ยอดที่พิมพ์ไว้หายไปด้วย เติมแค่หมายเหตุแล้วกดซ้ำจึงปิดกะไม่ได้ (ผู้ใช้เจอ 2026-12-22)
   */
  const [countedCash, setCountedCash] = useState("");
  const [note, setNote] = useState("");

  const { t } = useT();

  return (
    <details className="panel p-6">
      {/* หน้าตาเป็นปุ่มชัด ๆ (2026-12-21 · เดิมเป็นแถวตัวเล็กที่หาไม่เจอ) แต่ยังพับฟอร์มไว้ — ต้องกรอกเงินที่นับได้ก่อนกดปิดจริง */}
      <summary className="btn btn-primary btn-block cursor-pointer list-none [&::-webkit-details-marker]:hidden">
        {t("pos.shift.closeTitle")}
      </summary>

      <form action={formAction} className="flex flex-col gap-3 pt-4">
        <input type="hidden" name="shiftId" value={shiftId} />

        <p className="text-[15px]">{t("pos.shift.expectedLine", { amount: expectedLabel })}</p>

        <label className="flex flex-col gap-1">
          <span className="kicker">{t("pos.shift.countedLabel")}</span>
          <input
            name="countedCash"
            value={countedCash}
            onChange={(event) => setCountedCash(event.target.value)}
            type="text"
            inputMode="decimal"
            required
            className="input display h-14 text-[18px]"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="kicker">{t("pos.shift.noteLabel")}</span>
          <input
            name="note"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            type="text"
            maxLength={200}
            placeholder={t("pos.shift.notePlaceholder")}
            className="input h-12"
          />
        </label>

        {state.status === "error" ? (
          <p role="alert" className="alert">
            {t(state.messageKey, state.params)}
          </p>
        ) : null}

        <SubmitButton
          pendingLabel={t("pos.shift.closePending")}
          className="btn btn-primary h-14 text-base"
        >
          {t("pos.shift.closeButton")}
        </SubmitButton>
      </form>
    </details>
  );
}
