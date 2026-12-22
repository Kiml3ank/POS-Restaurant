"use client";

import { useActionState, useState } from "react";

import { useT } from "@/components/i18n-provider";
import { SubmitButton } from "@/components/submit-button";
import { timeFromMinute, WEEKDAY_ORDER, weekdayBit, ALL_WEEKDAYS } from "@/lib/branch-clock";
import { IDLE_FORM_STATE, type FormState } from "@/lib/form-state";
import type { Currency } from "@/lib/generated/prisma/enums";
import { formatAmount } from "@/lib/money";
import { bpToPercentText } from "@/lib/percent";
import { weekdayLabelKey } from "@/lib/promotion-summary";

import { deletePromotionAction, savePromotionAction } from "../actions";

/**
 * ฟอร์มโปรโมชัน (spec โปรโมชัน 2026-09-29 §6.1) — ฟอร์มเดียวทั้งสร้างและแก้
 *
 * ช่องเปอร์เซ็นต์/เงินเป็นข้อความ · แปลงเป็น bp/หน่วยย่อยที่ server (`percentToBp` · `parseMoneyInput`) ไม่คูณ float ที่นี่
 * เวลาใช้ `<input type="time">` ("HH:MM") · ว่างทั้งคู่ = ทั้งวัน
 */

type Options = {
  currency: Currency;
  categories: Array<{ id: string; name: string; items: Array<{ id: string; name: string }> }>;
  branches: Array<{ id: string; name: string }>;
};

type Promotion = {
  id: string;
  name: string;
  nameVi: string;
  nameLo: string;
  kind: "PERCENT" | "AMOUNT";
  value: number;
  startDay: string;
  endDay: string | null;
  weekdays: number;
  startMinute: number | null;
  endMinute: number | null;
  menuItemIds: string[];
  categoryIds: string[];
  branchIds: string[];
};

function Message({ state }: { state: FormState }) {
  const { t } = useT();

  if (state.status === "idle") {
    return null;
  }

  return (
    <p role={state.status === "error" ? "alert" : undefined} className={state.status === "error" ? "alert" : "kicker"}>
      {t(state.messageKey, state.params)}
    </p>
  );
}

/** ช่องติ๊กแบบชิป — ใช้กับวันในสัปดาห์ · เมนู · ร้าน */
function Chip({ name, value, label, defaultChecked }: { name: string; value?: string; label: string; defaultChecked: boolean }) {
  return (
    <label className="flex min-h-[40px] cursor-pointer items-center gap-2 rounded-full border border-[var(--color-line)] bg-[var(--color-bg)] px-3 has-[:checked]:border-[var(--color-accent)] has-[:checked]:font-bold">
      <input type="checkbox" name={name} value={value ?? "on"} defaultChecked={defaultChecked} className="size-4" />
      <span>{label}</span>
    </label>
  );
}

export function PromotionForm({
  promotion,
  options,
  today,
}: {
  promotion: Promotion | null;
  options: Options;
  today: string;
}) {
  const { t } = useT();
  const [state, formAction] = useActionState<FormState, FormData>(savePromotionAction, IDLE_FORM_STATE);
  const [deleteState, deleteAction] = useActionState<FormState, FormData>(deletePromotionAction, IDLE_FORM_STATE);
  const [kind, setKind] = useState<"PERCENT" | "AMOUNT">(promotion?.kind ?? "PERCENT");
  const [allBranches, setAllBranches] = useState((promotion?.branchIds.length ?? 0) === 0);
  const weekdays = promotion?.weekdays ?? ALL_WEEKDAYS;
  // ร้านที่ผูกไว้แต่ปิดใช้งานแล้ว (ไม่อยู่ในรายการให้ติ๊ก) — ส่งกลับไปเงียบ ๆ ไม่งั้นบันทึกแล้วโปรหลุดจากร้านนั้น (รีวิว 2026-09-29)
  const keptBranchIds = (promotion?.branchIds ?? []).filter((id) => !options.branches.some((branch) => branch.id === id));
  const valueDefault = promotion
    ? promotion.kind === "PERCENT"
      ? bpToPercentText(promotion.value)
      : formatAmount(promotion.value, options.currency)
    : "";

  return (
    <div className="flex flex-col gap-6">
      <form action={formAction} className="panel flex flex-col gap-5 p-5">
        {promotion ? <input type="hidden" name="id" value={promotion.id} /> : null}

        <div className="grid gap-4 sm:grid-cols-3">
          <label className="flex flex-col gap-1">
            <span className="kicker">{t("admin.promo.name")}</span>
            <input name="name" required maxLength={80} defaultValue={promotion?.name ?? ""} className="input h-12" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="kicker">{t("admin.promo.nameVi")}</span>
            <input name="nameVi" maxLength={80} defaultValue={promotion?.nameVi ?? ""} className="input h-12" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="kicker">{t("admin.i18n.nameLo")}</span>
            <input name="nameLo" lang="lo" maxLength={80} defaultValue={promotion?.nameLo ?? ""} className="input h-12" />
          </label>
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="kicker mb-1">{t("admin.promo.kind")}</legend>
          <div className="flex flex-wrap items-center gap-2">
            {(["PERCENT", "AMOUNT"] as const).map((option) => (
              <label
                key={option}
                className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full border border-[var(--color-line)] bg-[var(--color-bg)] px-4 has-[:checked]:border-[var(--color-accent)] has-[:checked]:font-bold"
              >
                <input
                  type="radio"
                  name="kind"
                  value={option}
                  checked={kind === option}
                  onChange={() => setKind(option)}
                  className="size-4"
                />
                <span>{t(option === "PERCENT" ? "admin.promo.kindPercent" : "admin.promo.kindAmount")}</span>
              </label>
            ))}
            <div className="flex items-center gap-2">
              {/* กว้างที่ <div> ครอบ — utility ทับ .input ใน .pos-skin ไม่ได้ (app/CLAUDE.md) */}
              <div className="w-[150px] flex-none">
                <input
                  name="value"
                  required
                  inputMode="decimal"
                  defaultValue={valueDefault}
                  aria-label={t("admin.promo.kind")}
                  className="input h-12 w-full text-right"
                />
              </div>
              <span className="kicker">{kind === "PERCENT" ? "%" : options.currency}</span>
            </div>
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-3">
          <legend className="kicker mb-1">{t("admin.promo.targets")}</legend>
          {options.categories.map((category) => (
            <div key={category.id} className="flex flex-col gap-2 rounded-[var(--radius-md)] border border-[var(--color-line)] p-3">
              <Chip
                name="categoryIds"
                value={category.id}
                label={`${category.name} · ${t("admin.promo.wholeCategory")}`}
                defaultChecked={promotion?.categoryIds.includes(category.id) ?? false}
              />
              {category.items.length > 0 ? (
                <div className="flex flex-wrap gap-2 pl-2">
                  {category.items.map((item) => (
                    <Chip
                      key={item.id}
                      name="menuItemIds"
                      value={item.id}
                      label={item.name}
                      defaultChecked={promotion?.menuItemIds.includes(item.id) ?? false}
                    />
                  ))}
                </div>
              ) : null}
            </div>
          ))}
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="kicker mb-1">{t("admin.promo.branches")}</legend>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              name="allBranches"
              checked={allBranches}
              onChange={(event) => setAllBranches(event.target.checked)}
              className="size-5"
            />
            <span>{t("admin.promo.allBranchesLabel")}</span>
          </label>
          {allBranches ? null : (
            <div className="flex flex-wrap gap-2">
              {keptBranchIds.map((id) => (
                <input key={id} type="hidden" name="branchIds" value={id} />
              ))}
              {options.branches.map((branch) => (
                <Chip
                  key={branch.id}
                  name="branchIds"
                  value={branch.id}
                  label={branch.name}
                  defaultChecked={promotion?.branchIds.includes(branch.id) ?? false}
                />
              ))}
            </div>
          )}
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1">
            <span className="kicker">{t("admin.promo.startDay")}</span>
            <input name="startDay" type="date" required defaultValue={promotion?.startDay ?? today} className="input h-12" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="kicker">{t("admin.promo.endDay")}</span>
            <input name="endDay" type="date" defaultValue={promotion?.endDay ?? ""} className="input h-12" />
          </label>
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="kicker mb-1">{t("admin.promo.days")}</legend>
          <div className="flex flex-wrap gap-2">
            {WEEKDAY_ORDER.map((code) => (
              <Chip
                key={code}
                name={`day_${code}`}
                label={t(weekdayLabelKey(code))}
                defaultChecked={(weekdays & weekdayBit(code)) !== 0}
              />
            ))}
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="kicker mb-1">{t("admin.promo.time")}</legend>
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-[150px] flex-none">
              <input
                name="startTime"
                type="time"
                defaultValue={promotion?.startMinute != null ? timeFromMinute(promotion.startMinute) : ""}
                aria-label={t("admin.promo.startTime")}
                className="input h-12 w-full"
              />
            </div>
            <span aria-hidden>–</span>
            <div className="w-[150px] flex-none">
              <input
                name="endTime"
                type="time"
                defaultValue={promotion?.endMinute != null ? timeFromMinute(promotion.endMinute) : ""}
                aria-label={t("admin.promo.endTime")}
                className="input h-12 w-full"
              />
            </div>
          </div>
        </fieldset>

        <Message state={state} />

        <SubmitButton pendingLabel={t("common.saving")} className="btn btn-primary btn-block">
          {t("common.save")}
        </SubmitButton>
      </form>

      {promotion ? (
        <form
          action={deleteAction}
          onSubmit={(event) => {
            if (!window.confirm(t("admin.promo.deleteConfirm"))) event.preventDefault();
          }}
          className="flex flex-col items-start gap-2"
        >
          <input type="hidden" name="id" value={promotion.id} />
          <SubmitButton pendingLabel={t("common.saving")} className="btn btn-secondary h-11">
            {t("admin.promo.delete")}
          </SubmitButton>
          <Message state={deleteState} />
        </form>
      ) : null}
    </div>
  );
}
