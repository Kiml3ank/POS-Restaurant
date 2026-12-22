"use client";

import { useT } from "@/components/i18n-provider";
import { useActionState, useId, useState, useTransition } from "react";

import { SubmitButton } from "@/components/submit-button";
import { IDLE_FORM_STATE, type FormState } from "@/lib/form-state";
import { MENU_IMAGE_MAX_BYTES, detectImageType } from "@/lib/menu-image";
import {
  DISH_LANGUAGES,
  DISH_LANGUAGE_LABEL,
  DISH_LANGUAGE_TAG,
  readMenuTranslation,
  type DishLanguage,
} from "@/lib/menu-i18n";
import type { MessageKey } from "@/lib/i18n/vi";
import type { Currency } from "@/lib/generated/prisma/enums";
import { formatAmount, formatMoney } from "@/lib/money";
import type { MenuEntity } from "@/lib/server/menu-admin";
import type { MenuOwner } from "@/lib/server/menu-scope";

import {
  deleteEntityAction,
  moveSortOrderAction,
  saveCategoryAction,
  saveMenuItemAction,
  saveMenuItemBranchSettingAction,
  saveMenuItemGroupsAction,
  saveModifierBranchPriceAction,
  saveModifierGroupAction,
  setChainStoppedAction,
  toggleAvailabilityAction,
  translateDishAction,
} from "../actions";

/**
 * ฟอร์มและปุ่มทั้งหมดของหลังร้าน (โมดูล 04)
 *
 * รวมไว้ไฟล์เดียวด้วยเหตุผลเดียวกับ `(pos)/pos/_components/table-actions.tsx`:
 * ทุกตัวเป็น `<form>` เล็ก ๆ ที่ยิง Server Action คนละตัวแต่หน้าตาเหมือนกันหมด
 * แยกเป็นไฟล์ละ 20 บรรทัดแล้วจะต้องไล่เปิดอ่านเจ็ดไฟล์เพื่อเข้าใจหน้าเดียว
 *
 * ทุกอันเป็น `<form>` จริง ไม่ใช่ onClick + fetch เพื่อให้ยังกดได้ก่อน JS โหลดเสร็จ
 * และปุ่ม submit ปิดตัวเองระหว่างรอผ่าน `useFormStatus` (กันกดรัว)
 *
 * **ราคาทุกช่องกรอกเป็น "หน่วยใหญ่" ที่คนอ่านออก** (120 / 120.50) แล้วให้ server
 * แปลงเป็นจำนวนเต็มหน่วยย่อยด้วย `parseMoneyInput()` ที่เดียว — ห้ามแปลงที่นี่
 * (กฎเดียวกับตอนรับเงินในบทที่ 11: ห้ามเชื่อตัวเลขที่ client แปลงมาให้)
 */

/** ข้อความ error ใต้ฟอร์ม — คืน null เมื่อไม่มี เพื่อไม่ให้กินที่ว่างเปล่า ๆ */
function FormError({ state }: { state: FormState }) {
  const { t } = useT();

  if (state.status !== "error") {
    return null;
  }

  return (
    <p role="alert" className="alert">
      {t(state.messageKey, state.params)}
    </p>
  );
}

/**
 * ปุ่ม "ของหมด / มีของ"
 *
 * ปุ่มเดียวสลับสองสถานะ ไม่ใช่ checkbox เพราะต้องกดได้ด้วยนิ้วโป้งบนแท็บเล็ต
 * ระหว่างที่อีกมือถือของอยู่ และต้องอ่านออกจากระยะแขนว่าตอนนี้เมนูนี้ขายอยู่ไหม
 *
 * ป้ายบนปุ่มคือ **สถานะปัจจุบัน** ไม่ใช่สิ่งที่จะเกิดขึ้นเมื่อกด — คนอ่านลิสต์
 * ยาว ๆ ต้องกวาดตาแล้วรู้ทันทีว่าอะไรหมดบ้าง ไม่ใช่ต้องแปลงในหัวทีละบรรทัด
 */
export function AvailabilityToggle({
  entity,
  id,
  available,
  disabled = false,
}: {
  entity: MenuEntity;
  id: string;
  available: boolean;
  disabled?: boolean;
}) {
  const { t } = useT();
  const [state, formAction] = useActionState<FormState, FormData>(
    toggleAvailabilityAction,
    IDLE_FORM_STATE,
  );

  return (
    <form action={formAction} className="flex flex-col items-end gap-1">
      <input type="hidden" name="entity" value={entity} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="next" value={available ? "false" : "true"} />

      <SubmitButton
        pendingLabel="…"
        disabled={disabled}
        className={`btn h-9 px-3 text-[13px] whitespace-nowrap ${
          available ? "btn-secondary" : "is-active"
        }`}
      >
        {t(available ? "admin.toggle.on" : "admin.toggle.off")}
      </SubmitButton>

      {state.status === "error" ? (
        <span role="alert" className="text-xs text-[var(--color-accent-700)]">
          {t(state.messageKey, state.params)}
        </span>
      ) : null}
    </form>
  );
}

/** เลื่อนลำดับขึ้น/ลง — สองฟอร์มแยกกันเพราะแต่ละอันส่งค่าคนละค่า */
export function MoveButtons({ entity, id }: { entity: MenuEntity; id: string }) {
  return (
    <div className="flex gap-1">
      <MoveButton entity={entity} id={id} direction="up" />
      <MoveButton entity={entity} id={id} direction="down" />
    </div>
  );
}

function MoveButton({
  entity,
  id,
  direction,
}: {
  entity: MenuEntity;
  id: string;
  direction: "up" | "down";
}) {
  const { t } = useT();
  const [, formAction] = useActionState<FormState, FormData>(
    moveSortOrderAction,
    IDLE_FORM_STATE,
  );

  return (
    <form action={formAction}>
      <input type="hidden" name="entity" value={entity} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="direction" value={direction} />
      {/*
        `relative` ไม่ใช่ของประดับ — `sr-only` ของ Tailwind คือ `position: absolute`
        ถ้าปุ่มไม่ได้ถูก position ไว้ ข้อความที่มองไม่เห็นนั้นจะไปยึดกับ viewport
        แล้วทะลุ `overflow: hidden` ของเชลล์ออกไปดันความสูงของทั้งหน้า
        (มี `position: relative` ที่ `.pos-skin` กันไว้อีกชั้นแล้ว แต่ตั้งไว้ตรงนี้ด้วย
         เพราะเป็นที่ที่ถูกต้องตามความหมาย: ป้ายนี้เป็นของปุ่มนี้)
      */}
      <SubmitButton
        pendingLabel="…"
        className="btn btn-secondary relative size-9 p-0 text-[13px]"
      >
        <span aria-hidden>{direction === "up" ? "↑" : "↓"}</span>
        <span className="sr-only">{t(direction === "up" ? "admin.move.up" : "admin.move.down")}</span>
      </SubmitButton>
    </form>
  );
}

/**
 * ปุ่มลบ — ถามยืนยันก่อนเสมอ
 *
 * ตัว server ปฏิเสธการลบของที่เคยถูกสั่งอยู่แล้ว (ดู menu-admin.ts) ปุ่มนี้จึงกัน
 * แค่ "กดพลาด" ไม่ใช่กันข้อมูลเสีย — ถ้า JS ไม่ทำงาน confirm จะถูกข้ามไป
 * ซึ่งยอมรับได้ เพราะด่านจริงอยู่ฝั่ง server
 */
export function DeleteButton({
  entity,
  id,
  name,
}: {
  entity: MenuEntity;
  id: string;
  name: string;
}) {
  const { t } = useT();
  const [state, formAction] = useActionState<FormState, FormData>(
    deleteEntityAction,
    IDLE_FORM_STATE,
  );

  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        if (!window.confirm(t("admin.delete.confirm", { name }))) {
          event.preventDefault();
        }
      }}
      className="flex flex-col gap-2"
    >
      <input type="hidden" name="entity" value={entity} />
      <input type="hidden" name="id" value={id} />

      <SubmitButton pendingLabel={t("common.deleting")} className="btn btn-secondary h-11">
        {t("admin.delete.button")}
      </SubmitButton>

      <FormError state={state} />
    </form>
  );
}

export function CategoryForm({
  category,
  owner = "branch",
}: {
  category: { id: string; name: string; translations?: unknown } | null;
  /** ใช้ตอนสร้างเท่านั้น — แก้ของเดิม server อ่านเจ้าของจากแถว */
  owner?: MenuOwner;
}) {
  const { t } = useT();
  const [state, formAction] = useActionState<FormState, FormData>(
    saveCategoryAction,
    IDLE_FORM_STATE,
  );
  const nameId = useId();

  return (
    <form action={formAction} className="flex flex-col gap-4">
      {category ? (
        <input type="hidden" name="id" value={category.id} />
      ) : (
        <input type="hidden" name="owner" value={owner} />
      )}

      <div className="flex flex-col gap-2">
        <label htmlFor={nameId} className="kicker">
          {t("admin.category.name")}
        </label>
        <input
          id={nameId}
          name="name"
          defaultValue={category?.name ?? ""}
          required
          autoComplete="off"
          placeholder={t("admin.category.placeholder")}
          className="input display h-12 text-[16px]"
        />
      </div>

      <TranslatedTextField name="nameVi" label={t("admin.i18n.nameVi")} defaultValue={readMenuTranslation(category?.translations, "vi", "name")} />
      <TranslatedTextField lang="lo" name="nameLo" label={t("admin.i18n.nameLo")} defaultValue={readMenuTranslation(category?.translations, "lo", "name")} />

      <FormError state={state} />

      <SubmitButton pendingLabel={t("common.saving")} className="btn btn-primary display h-12">
        {t(category ? "common.saveChanges" : "admin.category.add")}
      </SubmitButton>
    </form>
  );
}

export function MenuItemForm({
  item,
  categories,
  stations,
  currency,
  owner = "branch",
}: {
  item: {
    id: string;
    name: string;
    description: string | null;
    categoryId: string;
    stationCode: string | null;
    imageUrl: string | null;
    basePrice: number;
    translations?: unknown;
  } | null;
  categories: { id: string; name: string; isAvailable: boolean }[];
  /** สถานีของร้านที่กำลังทำงาน — ค่าที่ส่งคือ "รหัส" เพราะเมนูเชนหาสถานีของแต่ละร้านด้วยรหัส */
  stations: { code: string; name: string }[];
  /** สกุลของราคาในช่อง — เมนูเชนใช้สกุลของเชน · เมนูร้านใช้สกุลของร้าน */
  currency: Currency;
  /** ใช้ตอนสร้างเท่านั้น */
  owner?: MenuOwner;
}) {
  const { t } = useT();
  const [state, formAction] = useActionState<FormState, FormData>(
    saveMenuItemAction,
    IDLE_FORM_STATE,
  );
  const fieldId = useId();
  const [imageUrl, setImageUrl] = useState(item?.imageUrl ?? "");

  return (
    <form action={formAction} className="flex flex-col gap-4">
      {item ? (
        <input type="hidden" name="id" value={item.id} />
      ) : (
        <input type="hidden" name="owner" value={owner} />
      )}

      <div className="flex flex-col gap-2">
        <label htmlFor={`${fieldId}-name`} className="kicker">
          {t("admin.item.name")}
        </label>
        <input
          id={`${fieldId}-name`}
          name="name"
          defaultValue={item?.name ?? ""}
          required
          autoComplete="off"
          className="input display h-12 text-[16px]"
        />
      </div>

      <TranslatedTextField name="nameVi" label={t("admin.i18n.nameVi")} defaultValue={readMenuTranslation(item?.translations, "vi", "name")} />

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <label htmlFor={`${fieldId}-price`} className="kicker">
            {t("admin.item.price", {
              symbol: formatMoney(0, currency).replace(/[\d.,\s]/g, "") || currency,
            })}
          </label>
          {/*
            inputMode="decimal" ไม่ใช่ type="number" — เหตุผลเดียวกับช่องรับเงินสด
            ในบทที่ 11: type="number" กินค่าที่พิมพ์ผิดรูปแบบทิ้งเงียบ ๆ
            ค่าที่ส่งไปเป็น "ข้อความที่คนพิมพ์" server เป็นคนแปลงเอง
          */}
          <input
            id={`${fieldId}-price`}
            name="basePrice"
            inputMode="decimal"
            defaultValue={item ? formatAmount(item.basePrice, currency) : ""}
            required
            autoComplete="off"
            placeholder={formatAmount(0, currency)}
            className="input display h-12 text-right text-[16px] tabular-nums"
          />
        </div>

        <div className="flex flex-col gap-2">
          <label htmlFor={`${fieldId}-category`} className="kicker">
            {t("admin.item.category")}
          </label>
          <select
            id={`${fieldId}-category`}
            name="categoryId"
            defaultValue={item?.categoryId ?? categories[0]?.id ?? ""}
            required
            className="input h-12 text-[15px]"
          >
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
                {category.isAvailable ? "" : ` ${t("admin.item.categoryDisabled")}`}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor={`${fieldId}-station`} className="kicker">
          {t("admin.item.station")}
        </label>
        <select
          id={`${fieldId}-station`}
          name="stationCode"
          defaultValue={item?.stationCode ?? ""}
          className="input h-12 text-[15px]"
        >
          {/*
            "ไม่ต้องผ่านครัว" ไม่ใช่ตัวเลือกสำรอง แต่เป็นสถานะที่มีความหมายชัดเจน:
            ของพวกนี้ (น้ำขวด ขนมซอง) ข้ามไป READY ตั้งแต่ตอนกดส่ง เพราะไม่มีใคร
            ต้องทำมัน — ถ้าเลือกผิดเป็นสถานีครัว มันจะไปค้างรอครัวกดบนจอที่ไม่มีใครดู
          */}
          <option value="">{t("admin.item.noStation")}</option>
          {stations.map((station) => (
            <option key={station.code} value={station.code}>
              {station.name} ({station.code})
            </option>
          ))}
          {/* รหัสที่เมนูเชนใช้แต่ร้านนี้ไม่มี — ต้องยังเลือกค้างไว้ได้ ไม่งั้นกดบันทึกแล้วรหัสหายเงียบ ๆ */}
          {item?.stationCode && !stations.some((station) => station.code === item.stationCode) ? (
            <option value={item.stationCode}>{item.stationCode}</option>
          ) : null}
        </select>
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor={`${fieldId}-description`} className="kicker">
          {t("admin.item.description")}
        </label>
        <textarea
          id={`${fieldId}-description`}
          name="description"
          defaultValue={item?.description ?? ""}
          rows={2}
          className="input py-2 text-[15px]"
        />
      </div>

      <TranslatedTextField
        name="descriptionVi"
        label={t("admin.i18n.descriptionVi")}
        defaultValue={readMenuTranslation(item?.translations, "vi", "description")}
        multiline
      />

      <DishLanguageFields translations={item?.translations} />

      <div className="flex flex-col gap-2">
        <label htmlFor={`${fieldId}-image`} className="kicker">
          {t("admin.item.image")}
        </label>
        <input
          id={`${fieldId}-image`}
          name="imageUrl"
          value={imageUrl}
          onChange={(event) => setImageUrl(event.target.value)}
          autoComplete="off"
          placeholder="https://…"
          className="input h-12 text-[14px]"
        />
        <MenuImageUpload onUploaded={setImageUrl} />
        {/*
          พรีวิวด้วย <img> ธรรมดา ไม่ใช่ next/image โดยตั้งใจ — โดเมนที่พนักงาน
          เพิ่งพิมพ์เข้ามาอาจไม่อยู่ใน images.remotePatterns แล้ว next/image
          จะโยน error ทั้งหน้าแทนที่จะแค่แสดงรูปไม่ขึ้น ที่นี่ต้องการให้ "เห็นว่าลิงก์ใช้ได้ไหม"
          ส่วนหน้าลูกค้ายังใช้ next/image เหมือนเดิม
        */}
        {imageUrl.startsWith("https://") || imageUrl.startsWith("/") ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={imageUrl}
            alt=""
            className="h-40 w-full rounded-[var(--radius-md)] border border-[var(--color-line)] object-cover"
          />
        ) : null}
      </div>

      <FormError state={state} />

      <SubmitButton pendingLabel={t("common.saving")} className="btn btn-primary display h-12">
        {t(item ? "common.saveChanges" : "admin.item.add")}
      </SubmitButton>
    </form>
  );
}

/**
 * ผูกกลุ่มตัวเลือกเข้ากับเมนู — ติ๊กแล้วกดบันทึกทั้งชุด
 *
 * ตั้งใจให้เป็นฟอร์มแยกจากฟอร์มเมนู (คนละปุ่มบันทึก) เพราะเมนูต้องมีตัวตนใน DB ก่อน
 * ถึงจะผูกกลุ่มได้ — ถ้ารวมเป็นฟอร์มเดียว ตอน "เพิ่มเมนูใหม่" จะต้องมีสถานะกลาง
 * ที่ผูกกลุ่มกับเมนูที่ยังไม่มี id ซึ่งซับซ้อนโดยไม่จำเป็น
 */
export function MenuItemGroupsForm({
  menuItemId,
  groups,
  selectedIds,
}: {
  menuItemId: string;
  groups: { id: string; name: string; isActive: boolean; required: boolean }[];
  selectedIds: string[];
}) {
  const { t } = useT();
  const [state, formAction] = useActionState<FormState, FormData>(
    saveMenuItemGroupsAction,
    IDLE_FORM_STATE,
  );

  if (groups.length === 0) {
    return (
      <p className="kicker">{t("admin.item.noGroups", { page: t("admin.nav.options") })}</p>
    );
  }

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <input type="hidden" name="menuItemId" value={menuItemId} />

      <ul className="flex flex-col gap-2">
        {groups.map((group) => (
          <li key={group.id}>
            <label className="flex items-center gap-3 border border-[var(--color-divider)] px-3 py-2">
              <input
                type="checkbox"
                name="modifierGroupId"
                value={group.id}
                defaultChecked={selectedIds.includes(group.id)}
                className="size-5 flex-none accent-[var(--color-accent)]"
              />
              <span className="display text-[15px]">{group.name}</span>
              {group.required ? <span className="tag tag-accent">{t("item.required")}</span> : null}
              {group.isActive ? null : <span className="tag tag-neutral">{t("common.disabled")}</span>}
            </label>
          </li>
        ))}
      </ul>

      <FormError state={state} />

      {state.status === "success" ? (
        <p role="status" className="kicker kicker-accent">
          {t(state.messageKey, state.params)}
        </p>
      ) : null}

      <SubmitButton pendingLabel={t("common.saving")} className="btn btn-secondary h-11">
        {t("admin.item.saveGroups")}
      </SubmitButton>
    </form>
  );
}

type ModifierRow = { key: string; id: string | null; name: string; nameVi: string; nameLo: string; priceText: string };

/**
 * ฟอร์มกลุ่มตัวเลือก + ตัวเลือกย่อยในฟอร์มเดียว
 *
 * ตัวเลือกย่อยส่งเป็น "อาเรย์ขนาน" (`modifierId[]` / `modifierName[]` / `modifierPrice[]`)
 * ซึ่งเป็นวิธีที่ `<form>` ธรรมดาส่งรายการซ้ำได้โดยไม่ต้องพึ่ง JSON —
 * ฝั่ง server จับคู่ด้วย index เดียวกัน (ดู saveModifierGroupAction)
 *
 * ต้องมี client state ที่นี่จริง ๆ เพราะจำนวนแถวเพิ่ม/ลดได้ ซึ่งเป็นจุดเดียว
 * ในทั้งโมดูลที่ RSC + ฟอร์มธรรมดาทำแทนไม่ได้
 */
export function ModifierGroupForm({
  group,
  currency,
  owner = "branch",
}: {
  /** ใช้ตอนสร้างเท่านั้น */
  owner?: MenuOwner;
  group: {
    id: string;
    name: string;
    required: boolean;
    minSelect: number;
    maxSelect: number;
    translations?: unknown;
    modifiers: { id: string; name: string; priceDelta: number; isAvailable: boolean; translations?: unknown }[];
  } | null;
  currency: Currency;
}) {
  const { t } = useT();
  const [state, formAction] = useActionState<FormState, FormData>(
    saveModifierGroupAction,
    IDLE_FORM_STATE,
  );
  const fieldId = useId();

  const [rows, setRows] = useState<ModifierRow[]>(() =>
    group && group.modifiers.length > 0
      ? group.modifiers.map((modifier) => ({
          key: modifier.id,
          id: modifier.id,
          name: modifier.name,
          nameVi: readMenuTranslation(modifier.translations, "vi", "name") ?? "",
          nameLo: readMenuTranslation(modifier.translations, "lo", "name") ?? "",
          priceText: formatAmount(modifier.priceDelta, currency),
        }))
      : [{ key: "new-0", id: null, name: "", nameVi: "", nameLo: "", priceText: formatAmount(0, currency) }],
  );

  const updateRow = (key: string, patch: Partial<ModifierRow>) =>
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));

  return (
    <form action={formAction} className="flex flex-col gap-5">
      {group ? (
        <input type="hidden" name="id" value={group.id} />
      ) : (
        <input type="hidden" name="owner" value={owner} />
      )}

      <div className="flex flex-col gap-2">
        <label htmlFor={`${fieldId}-name`} className="kicker">
          {t("admin.mod.name")}
        </label>
        <input
          id={`${fieldId}-name`}
          name="name"
          defaultValue={group?.name ?? ""}
          required
          autoComplete="off"
          placeholder={t("admin.mod.namePlaceholder")}
          className="input display h-12 text-[16px]"
        />
      </div>

      <TranslatedTextField name="nameVi" label={t("admin.i18n.nameVi")} defaultValue={readMenuTranslation(group?.translations, "vi", "name")} />
      <TranslatedTextField lang="lo" name="nameLo" label={t("admin.i18n.nameLo")} defaultValue={readMenuTranslation(group?.translations, "lo", "name")} />

      <div className="flex flex-col gap-3 border border-[var(--color-divider)] p-3">
        <label className="flex items-center gap-3">
          <input
            type="checkbox"
            name="required"
            defaultChecked={group?.required ?? false}
            className="size-5 flex-none accent-[var(--color-accent)]"
          />
          <span className="display text-[15px]">{t("admin.mod.required")}</span>
        </label>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <label htmlFor={`${fieldId}-min`} className="kicker">
              {t("admin.mod.min")}
            </label>
            <input
              id={`${fieldId}-min`}
              name="minSelect"
              type="number"
              min={0}
              step={1}
              defaultValue={group?.minSelect ?? 0}
              className="input h-11 text-right tabular-nums"
            />
          </div>

          <div className="flex flex-col gap-2">
            <label htmlFor={`${fieldId}-max`} className="kicker">
              {t("admin.mod.max")}
            </label>
            <input
              id={`${fieldId}-max`}
              name="maxSelect"
              type="number"
              min={1}
              step={1}
              defaultValue={group?.maxSelect ?? 1}
              className="input h-11 text-right tabular-nums"
            />
          </div>
        </div>

        <p className="kicker">{t("admin.mod.maxHint")}</p>
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-3">
          <span className="kicker">{t("admin.mod.options")}</span>
          <span className="kicker">{t("admin.mod.deltaHint")}</span>
        </div>

        {rows.map((row, index) => (
          <div key={row.key} className="flex items-end gap-2">
            <input type="hidden" name="modifierId" value={row.id ?? ""} />

            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <label htmlFor={`${fieldId}-mod-${index}`} className="sr-only">
                {t("admin.mod.optionName", { n: index + 1 })}
              </label>
              <input
                id={`${fieldId}-mod-${index}`}
                name="modifierName"
                value={row.name}
                onChange={(event) => updateRow(row.key, { name: event.target.value })}
                autoComplete="off"
                placeholder={t("admin.mod.optionPlaceholder")}
                className="input h-11 text-[15px]"
              />
              {/* ช่องละหนึ่งแถวเสมอ (แม้ว่าง) — ส่งเป็นอาเรย์ขนานกับ modifierName ต้องยาวเท่ากัน */}
              <label htmlFor={`${fieldId}-mod-en-${index}`} className="sr-only">
                {t("admin.i18n.optionVi", { n: index + 1 })}
              </label>
              <input
                id={`${fieldId}-mod-en-${index}`}
                name="modifierNameVi"
                value={row.nameVi}
                onChange={(event) => updateRow(row.key, { nameVi: event.target.value })}
                autoComplete="off"
                placeholder={t("admin.i18n.optionViPlaceholder")}
                className="input h-10 text-[14px]"
              />
              <label htmlFor={`${fieldId}-mod-lo-${index}`} className="sr-only">
                {t("admin.i18n.optionLo", { n: index + 1 })}
              </label>
              <input
                id={`${fieldId}-mod-lo-${index}`}
                name="modifierNameLo"
                lang="lo"
                value={row.nameLo}
                onChange={(event) => updateRow(row.key, { nameLo: event.target.value })}
                autoComplete="off"
                placeholder={t("admin.i18n.optionLoPlaceholder")}
                className="input h-10 text-[14px]"
              />
            </div>

            <div className="flex w-[110px] flex-none flex-col gap-1">
              <label htmlFor={`${fieldId}-price-${index}`} className="sr-only">
                {t("admin.mod.optionPrice", { n: index + 1 })}
              </label>
              <input
                id={`${fieldId}-price-${index}`}
                name="modifierPrice"
                inputMode="decimal"
                value={row.priceText}
                onChange={(event) => updateRow(row.key, { priceText: event.target.value })}
                autoComplete="off"
                className="input h-11 text-right tabular-nums"
              />
            </div>

            <button
              type="button"
              onClick={() => setRows((current) => current.filter((item) => item.key !== row.key))}
              disabled={rows.length === 1}
              aria-label={t("admin.mod.removeOption", { n: index + 1 })}
              className="btn btn-secondary size-11 flex-none p-0"
            >
              ✕
            </button>
          </div>
        ))}

        <button
          type="button"
          onClick={() =>
            setRows((current) => [
              ...current,
              {
                key: `new-${Date.now()}`,
                id: null,
                name: "",
                nameVi: "",
                nameLo: "",
                priceText: formatAmount(0, currency),
              },
            ])
          }
          className="btn btn-secondary h-11"
        >
          {t("admin.mod.addOption")}
        </button>

        {group ? (
          <p className="kicker">
            {t("admin.mod.removedLead")} <strong>{t("admin.mod.removedStrong")}</strong>
            {t("admin.mod.removedTail")}
          </p>
        ) : null}
      </div>

      <FormError state={state} />

      <SubmitButton pendingLabel={t("common.saving")} className="btn btn-primary display h-12">
        {t(group ? "common.saveChanges" : "admin.mod.create")}
      </SubmitButton>
    </form>
  );
}

/**
 * "ที่ร้านนี้" ของเมนูเชน — ขายไหม + ราคาของร้าน (ว่าง = ใช้ราคาเชน)
 *
 * แยกจากฟอร์มข้อมูลเมนูเพราะคนละสิทธิ์: ผู้จัดการร้านตั้งค่านี้ได้ แต่แก้เมนูเชนไม่ได้
 * ของหมดไม่อยู่ที่นี่ — ใช้ปุ่มของหมดบนลิสต์ (งานกลางกะที่ต้องกดเร็ว)
 */
export function MenuItemBranchForm({
  menuItemId,
  offered,
  price,
  chainPrice,
  currency,
}: {
  menuItemId: string;
  offered: boolean;
  price: number | null;
  /** ราคาเชนในสกุลของร้าน — null เมื่อสกุลไม่ตรงกัน (ร้านต้องตั้งราคาเอง) */
  chainPrice: number | null;
  currency: Currency;
}) {
  const { t } = useT();
  const [state, formAction] = useActionState<FormState, FormData>(
    saveMenuItemBranchSettingAction,
    IDLE_FORM_STATE,
  );
  const fieldId = useId();

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="menuItemId" value={menuItemId} />

      <label className="flex items-center gap-3">
        <input
          type="checkbox"
          name="offered"
          defaultChecked={offered}
          className="size-5 flex-none accent-[var(--color-accent)]"
        />
        <span className="display text-[15px]">{t("admin.item.offered")}</span>
      </label>

      <div className="flex flex-col gap-2">
        <label htmlFor={`${fieldId}-price`} className="kicker">
          {t("admin.item.branchPrice")}
        </label>
        <input
          id={`${fieldId}-price`}
          name="price"
          inputMode="decimal"
          defaultValue={price === null ? "" : formatAmount(price, currency)}
          autoComplete="off"
          placeholder={chainPrice === null ? "" : formatAmount(chainPrice, currency)}
          className="input display h-12 text-right text-[16px] tabular-nums"
        />
      </div>

      <FormError state={state} />

      {state.status === "success" ? (
        <p role="status" className="kicker kicker-accent">
          {t(state.messageKey, state.params)}
        </p>
      ) : null}

      <SubmitButton pendingLabel={t("common.saving")} className="btn btn-secondary h-11">
        {t("common.saveChanges")}
      </SubmitButton>
    </form>
  );
}

/** ราคาของร้านให้ตัวเลือกของเชนหนึ่งตัว — ฟอร์มละแถว บันทึกทีละตัว */
export function ModifierBranchPriceForm({
  modifierId,
  name,
  price,
  chainPrice,
  currency,
}: {
  modifierId: string;
  name: string;
  price: number | null;
  chainPrice: number | null;
  currency: Currency;
}) {
  const { t } = useT();
  const [state, formAction] = useActionState<FormState, FormData>(
    saveModifierBranchPriceAction,
    IDLE_FORM_STATE,
  );

  return (
    <form action={formAction} className="flex flex-wrap items-center gap-3">
      <input type="hidden" name="modifierId" value={modifierId} />
      <span className="display min-w-0 flex-1 text-[15px]">{name}</span>
      <input
        name="price"
        inputMode="decimal"
        aria-label={t("admin.item.branchPrice")}
        defaultValue={price === null ? "" : formatAmount(price, currency)}
        autoComplete="off"
        placeholder={chainPrice === null ? "" : formatAmount(chainPrice, currency)}
        className="input h-10 w-32 text-right text-[15px] tabular-nums"
      />
      <SubmitButton pendingLabel="…" className="btn btn-secondary h-10 px-3 text-[13px]">
        {t("common.save")}
      </SubmitButton>
      {state.status === "error" ? (
        <span role="alert" className="w-full text-xs text-[var(--color-accent-700)]">
          {t(state.messageKey, state.params)}
        </span>
      ) : null}
    </form>
  );
}

/** เจ้าของเชน: หยุดขาย/ขายต่อ ทุกร้าน — ป้ายบนปุ่มคือสิ่งที่จะเกิดเมื่อกด (ไม่ใช่ปุ่มสถานะแบบของหมด) */
export function ChainStopButton({
  entity,
  id,
  stopped,
}: {
  entity: "menuItem" | "modifier";
  id: string;
  stopped: boolean;
}) {
  const { t } = useT();
  const [state, formAction] = useActionState<FormState, FormData>(
    setChainStoppedAction,
    IDLE_FORM_STATE,
  );

  return (
    <form action={formAction} className="flex flex-col gap-2">
      <input type="hidden" name="entity" value={entity} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="stopped" value={stopped ? "false" : "true"} />
      <SubmitButton pendingLabel="…" className="btn btn-secondary h-11">
        {t(stopped ? "admin.item.chainResume" : "admin.item.chainStop")}
      </SubmitButton>
      <FormError state={state} />
    </form>
  );
}

/** errorKey ที่ POST /api/menu-images คืนได้ — ค่าอื่น (เน็ตหลุด · 500) ตกเป็น image_upload_failed */
const UPLOAD_ERRORS = [
  "error.cannot_edit_item",
  "error.image_missing",
  "error.image_too_large",
  "error.image_type_invalid",
] as const;

type UploadState =
  | { status: "idle" | "uploading" | "done" }
  | { status: "error"; errorKey: (typeof UPLOAD_ERRORS)[number] | "error.image_upload_failed" };

/**
 * ปุ่มอัปโหลดรูปจากเครื่อง (2026-09-26) — อัปแล้ว **เติมลิงก์ลงช่อง imageUrl เดิม** ไม่บันทึกเมนูเอง
 * การผูกรูปกับเมนูไปทางปุ่มบันทึกเดิม (สิทธิ์เชน/ร้าน + AuditLog อยู่ที่ upsertMenuItem)
 *
 * เช็คขนาด/ชนิดก่อนส่งด้วยกติกาชุดเดียวกับ server (`lib/menu-image.ts`) — ไม่ต้องรออัปทั้งไฟล์แล้วค่อยรู้ว่าไม่ผ่าน
 * · server ตรวจซ้ำเสมอ (ยิง POST ตรงได้) · `<input type="file">` ไม่มี name → ไม่ติดไปกับฟอร์มเมนู
 */
function MenuImageUpload({ onUploaded }: { onUploaded: (url: string) => void }) {
  const { t } = useT();
  const inputId = useId();
  const [state, setState] = useState<UploadState>({ status: "idle" });

  async function upload(file: File) {
    if (file.size > MENU_IMAGE_MAX_BYTES) {
      setState({ status: "error", errorKey: "error.image_too_large" });
      return;
    }

    if (!detectImageType(new Uint8Array(await file.slice(0, 16).arrayBuffer()))) {
      setState({ status: "error", errorKey: "error.image_type_invalid" });
      return;
    }

    setState({ status: "uploading" });

    try {
      const body = new FormData();
      body.append("file", file);
      const response = await fetch("/api/menu-images", { method: "POST", body });
      const json = (await response.json()) as { ok: boolean; url?: string; errorKey?: string };

      if (json.ok && json.url) {
        onUploaded(json.url);
        setState({ status: "done" });
        return;
      }

      const known = UPLOAD_ERRORS.find((key) => key === json.errorKey);
      setState({ status: "error", errorKey: known ?? "error.image_upload_failed" });
    } catch {
      setState({ status: "error", errorKey: "error.image_upload_failed" });
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <label
        htmlFor={inputId}
        aria-disabled={state.status === "uploading"}
        className="btn btn-secondary cursor-pointer"
      >
        {state.status === "uploading" ? t("admin.item.imageUploading") : t("admin.item.imageUpload")}
      </label>
      <input
        id={inputId}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        disabled={state.status === "uploading"}
        onChange={(event) => {
          const file = event.target.files?.[0];
          // ล้างค่าให้เลือกไฟล์เดิมซ้ำได้ (onChange ไม่ยิงถ้าเลือกไฟล์ชื่อเดิม)
          event.target.value = "";
          if (file) void upload(file);
        }}
      />
      {state.status === "done" ? <span className="kicker">{t("admin.item.imageUploaded")}</span> : null}
      {state.status === "error" ? (
        <span role="alert" className="alert">
          {t(state.errorKey)}
        </span>
      ) : null}
    </div>
  );
}

/**
 * ช่องชื่อภาษาเวียดนาม/ลาวของเมนู (2026-09-26 · ลาว 2026-12-22) — คนที่เลือกภาษานั้นเห็นชื่อนี้ · ว่าง = ใช้ชื่อหลัก (`lib/menu-i18n.ts`)
 * ไม่บังคับกรอก · จอครัว/ใบเสร็จยังใช้ชื่อหลักเสมอ
 */
function TranslatedTextField({
  lang = "vi",
  name,
  label,
  defaultValue,
  multiline = false,
}: {
  lang?: "vi" | "lo";
  name: string;
  label: string;
  defaultValue: string | null;
  multiline?: boolean;
}) {
  const { t } = useT();
  const id = useId();

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="kicker">
        {label}
      </label>
      {multiline ? (
        <textarea
          id={id}
          name={name}
          defaultValue={defaultValue ?? ""}
          rows={2}
          lang={lang}
          placeholder={t(lang === "lo" ? "admin.i18n.placeholderLo" : "admin.i18n.placeholder")}
          className="input py-2 text-[15px]"
        />
      ) : (
        <input
          id={id}
          name={name}
          defaultValue={defaultValue ?? ""}
          lang={lang}
          autoComplete="off"
          placeholder={t(lang === "lo" ? "admin.i18n.placeholderLo" : "admin.i18n.placeholder")}
          className="input h-11 text-[15px]"
        />
      )}
    </div>
  );
}

type DishDraft = Record<DishLanguage, { name: string; description: string }>;

/**
 * ชื่อ/คำอธิบายเมนูภาษาไทย · ลาว · จีน · เกาหลี (feedback อาจารย์ 2026-11-07 ข้อ 5)
 *
 * เป็นช่องธรรมดาในฟอร์มเมนู (ชื่อช่อง `name_<lang>` / `description_<lang>`) — บันทึกพร้อมเมนูด้วยปุ่ม "บันทึก" เดิม
 * ปุ่ม "แปลด้วย AI" แค่ **เติมช่อง** จากชื่อ/คำอธิบายภาษาหลักที่อยู่ในฟอร์มตอนนี้ (ยังไม่บันทึก) ให้เจ้าของตรวจก่อน
 * ช่องเป็น controlled เพราะ AI ต้องเขียนทับค่าได้ · กด AI ซ้ำ = เขียนทับทุกช่อง (ตั้งใจ — แก้ชื่อหลักแล้วแปลใหม่)
 */
function DishLanguageFields({ translations }: { translations: unknown }) {
  const { t } = useT();
  const id = useId();
  const [draft, setDraft] = useState<DishDraft>(() =>
    Object.fromEntries(
      DISH_LANGUAGES.map((lang) => [
        lang,
        {
          name: readMenuTranslation(translations, lang, "name") ?? "",
          description: readMenuTranslation(translations, lang, "description") ?? "",
        },
      ]),
    ) as DishDraft,
  );
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ kind: "ok" | "error"; key: MessageKey } | null>(null);

  function update(lang: DishLanguage, field: "name" | "description", value: string) {
    setDraft((current) => ({ ...current, [lang]: { ...current[lang], [field]: value } }));
  }

  function autoTranslate(form: HTMLFormElement | null) {
    // อ่านชื่อ/คำอธิบายภาษาหลัก "ที่พิมพ์อยู่ตอนนี้" — เมนูใหม่ที่ยังไม่บันทึกก็แปลได้
    const field = (name: string) => {
      const element = form?.elements.namedItem(name);
      return element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement ? element.value : "";
    };

    setMessage(null);
    startTransition(async () => {
      const result = await translateDishAction({ name: field("name"), description: field("description") });

      if (result.ok) {
        setDraft(result.data);
        setMessage({ kind: "ok", key: "admin.i18n.translated" });
      } else {
        setMessage({ kind: "error", key: result.errorKey });
      }
    });
  }

  return (
    <fieldset className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-[var(--color-line)] p-4">
      <legend className="kicker px-1">{t("admin.i18n.dishLanguages")}</legend>
      <p className="text-[13px] text-[var(--color-neutral-700)]">{t("admin.i18n.dishLanguagesHint")}</p>

      <div>
        <button
          type="button"
          disabled={pending}
          onClick={(event) => autoTranslate(event.currentTarget.form)}
          className="btn btn-secondary h-11 whitespace-nowrap"
        >
          {pending ? t("admin.i18n.translating") : t("admin.i18n.autoTranslate")}
        </button>
      </div>

      {message ? (
        <p
          role={message.kind === "error" ? "alert" : "status"}
          className={message.kind === "error" ? "alert" : "text-[13px] text-[var(--color-neutral-700)]"}
        >
          {t(message.key)}
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        {DISH_LANGUAGES.map((lang) => (
          <div key={lang} lang={DISH_LANGUAGE_TAG[lang]} className="flex flex-col gap-2">
            <span className="display text-[15px]">{DISH_LANGUAGE_LABEL[lang]}</span>
            <input
              id={`${id}-${lang}-name`}
              name={`name_${lang}`}
              value={draft[lang].name}
              onChange={(event) => update(lang, "name", event.target.value)}
              aria-label={`${DISH_LANGUAGE_LABEL[lang]} · ${t("admin.i18n.dishName")}`}
              placeholder={t("admin.i18n.dishName")}
              autoComplete="off"
              className="input h-11 text-[15px]"
            />
            <textarea
              id={`${id}-${lang}-description`}
              name={`description_${lang}`}
              value={draft[lang].description}
              onChange={(event) => update(lang, "description", event.target.value)}
              aria-label={`${DISH_LANGUAGE_LABEL[lang]} · ${t("admin.i18n.dishDescription")}`}
              placeholder={t("admin.i18n.dishDescription")}
              rows={2}
              className="input py-2 text-[14px]"
            />
          </div>
        ))}
      </div>
    </fieldset>
  );
}
