"use client";

import { useT } from "@/components/i18n-provider";
import { addTransitionType, useActionState } from "react";

import { SubmitButton } from "@/components/submit-button";
import { IDLE_FORM_STATE, type FormState } from "@/lib/form-state";
import type { Currency } from "@/lib/generated/prisma/enums";
import { formatMoney } from "@/lib/money";

import {
  cancelItemAction,
  closeTableAction,
  mergeTableAction,
  moveTableAction,
  openSalePointAction,
  openTableAction,
  posPlaceOrderAction,
  posServeItemAction,
  posSetLineQuantityAction,
  setCustomerNameAction,
} from "../actions";

/**
 * ปุ่มสั่งงานทั้งหมดของหน้าโต๊ะ (บทที่ 9)
 *
 * รวมไว้ไฟล์เดียวเพราะทุกตัวเป็นฟอร์มเล็ก ๆ ที่ยิง Server Action คนละตัวแต่
 * หน้าตาเหมือนกันหมด — แยกเป็น 5 ไฟล์แล้วจะเหลือไฟล์ละ 20 บรรทัดที่ต้องไล่เปิดอ่าน
 *
 * ทุกอันเป็น <form> จริง ไม่ใช่ onClick + fetch เพื่อให้ยังกดได้ก่อน JS โหลดเสร็จ
 * และปุ่ม submit ปิดตัวเองระหว่างรอผ่าน useFormStatus (กันกดรัวเหมือนฝั่งลูกค้า)
 *
 * หน้าตาใช้คลาสของ design system ที่ประกาศไว้ใน app/globals.css (.btn, .input,
 * .stepper, .alert) — ห้ามใส่สีดิบลงในไฟล์นี้ ถ้าต้องเพิ่มลุคใหม่ให้ไปเพิ่มคลาส
 * ที่นั่นแทน ไม่งั้นตอนปรับธีมจะต้องไล่แก้ทีละหน้า
 */

/**
 * เปิดบิลซื้อกลับใบใหม่
 *
 * ไม่ถามจำนวนลูกค้าต่างจาก `OpenTableForm` โดยตั้งใจ — ลูกค้าซื้อกลับไม่ได้นั่ง
 * "จำนวนคนต่อโต๊ะ" จึงไม่มีความหมายและไม่ควรไปปนในยอดขายต่อหัวของบทที่ 15
 *
 * เป็นปุ่มเดียวจบ ไม่มีฟอร์มให้กรอก เพราะจังหวะที่กดคือตอนลูกค้ายืนอยู่ตรงหน้า
 * แล้วกำลังจะเริ่มบอกออร์เดอร์ — อะไรที่ต้องกรอกก่อนถึงจะเริ่มรับออร์เดอร์ได้
 * จะกลายเป็นของที่พนักงานกรอกมั่ว ๆ ให้ผ่าน ๆ ไป (ชื่อลูกค้าเติมทีหลังได้)
 */
export function OpenSalePointForm({ tableId, label }: { tableId: string; label: string }) {
  const { t } = useT();
  const [state, formAction] = useActionState<FormState, FormData>(
    openSalePointAction,
    IDLE_FORM_STATE,
  );

  return (
    <form action={formAction} className="flex flex-col gap-2">
      <input type="hidden" name="tableId" value={tableId} />

      {state.status === "error" ? (
        <p role="alert" className="alert">
          {t(state.messageKey, state.params)}
        </p>
      ) : null}

      {/* `.btn-accent` ไม่มีใน globals.css — ปุ่มนี้เคยขึ้นเป็นตัวหนังสือเปล่า ๆ (2026-12-21 · ผู้ใช้ทักว่าไม่เหมือนปุ่ม) */}
      <SubmitButton className="btn btn-primary whitespace-nowrap px-5" pendingLabel={t("pos.openingBill")}>
        <span aria-hidden className="text-[20px] leading-none">+</span>
        {label}
      </SubmitButton>
    </form>
  );
}

/**
 * ปุ่ม × ลบบิลซื้อกลับที่ยังไม่มีของ (2026-12-21) — ใช้ `closeTableAction` ตัวเดิม (ตรวจสิทธิ์ · ปิดได้เฉพาะบิลที่ไม่มีของเข้าครัว · AuditLog)
 * เหตุผลเป็นข้อความคงที่ เพราะการ์ดโผล่ปุ่มนี้เฉพาะบิลที่ว่างจริง · server ยังตรวจซ้ำเองทุกครั้ง
 */
export function RemoveEmptyBillForm({ sessionId }: { sessionId: string }) {
  const { t } = useT();
  const [state, formAction] = useActionState<FormState, FormData>(closeTableAction, IDLE_FORM_STATE);

  return (
    <form action={formAction} className="flex flex-col items-end gap-1">
      <input type="hidden" name="sessionId" value={sessionId} />
      <input type="hidden" name="reason" value={t("pos.counter.removeReason")} />
      <SubmitButton
        className="btn btn-secondary size-11 p-0 text-[20px]"
        pendingLabel="…"
        label={t("pos.counter.remove")}
      >
        ×
      </SubmitButton>
      {state.status === "error" ? (
        <p role="alert" className="text-xs text-[var(--color-danger)]">
          {t(state.messageKey, state.params)}
        </p>
      ) : null}
    </form>
  );
}

/** เปิดโต๊ะ — ปุ่มเดียว · ไม่ถามจำนวนลูกค้าแล้ว (ผู้ใช้สั่งตัดออก 2026-09-26) — คอลัมน์ `pax` ยังอยู่ในฐานเป็น 1 เสมอ บิลเก่ายังอ่านได้ */
export function OpenTableForm({ tableId }: { tableId: string }) {
  const { t } = useT();
  // ติดชนิด `table-open` ให้ transition ของการกด → การ์ดนี้ "ขยาย" เป็นจอสั่งอาหารทั้งก้อน (`TABLE_MORPH` · 2026-12-21)
  // ต้องเรียกก่อน await — ชนิดที่เติมหลัง await ไม่ติดกับ transition นี้
  const [state, formAction] = useActionState<FormState, FormData>((previous, formData) => {
    addTransitionType("table-open");
    return openTableAction(previous, formData);
  }, IDLE_FORM_STATE);

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <input type="hidden" name="tableId" value={tableId} />

      {state.status === "error" ? (
        <p role="alert" className="alert">
          {t(state.messageKey, state.params)}
        </p>
      ) : null}

      <SubmitButton
        pendingLabel={t("common.openingTable")}
        className="btn btn-primary btn-block h-14 text-base"
      >
        {t("pos.openTable")}
      </SubmitButton>
    </form>
  );
}

/**
 * ปิดรอบโต๊ะแบบไม่คิดเงิน — ใช้เฉพาะโต๊ะที่ยังไม่มีบิลเข้าครัว
 * ซ่อนไว้ใน <details> เพราะเป็นปุ่มที่ไม่ควรกดพลาด และบังคับกรอกเหตุผลก่อนเสมอ
 */
export function CloseTableForm({ sessionId, label }: { sessionId: string; label: string }) {
  const { t } = useT();
  const [state, formAction] = useActionState<FormState, FormData>(
    closeTableAction,
    IDLE_FORM_STATE,
  );

  /*
    ปุ่มบนหัวจอ (2026-12-21 · เดิมพับอยู่ท้ายแท็บ "Món đã gửi" แคชเชียร์หาไม่เจอ และโผล่บนโต๊ะที่มีของส่งครัวแล้วซึ่งปิดไม่ได้)
    · หน้าจอแสดงเฉพาะรอบที่ยังไม่มีของเข้าครัว — ด่านจริงยังอยู่ที่ closeServiceSession() (error.table_has_kitchen_orders)
    · เหตุผลยังบังคับ ≥ 3 ตัว + AuditLog เหมือนเดิม · แผงลอยใต้ปุ่ม (absolute) ไม่ดันหัวจอที่สูงตายตัว
  */
  return (
    <details className="relative">
      <summary className="btn btn-secondary h-10 cursor-pointer list-none px-4 text-[15px] whitespace-nowrap [&::-webkit-details-marker]:hidden">
        {label}
      </summary>

      <form
        action={formAction}
        className="panel absolute top-full right-0 z-30 mt-2 flex w-[min(20rem,calc(100vw-2rem))] flex-col gap-3 p-4 whitespace-normal shadow-[var(--shadow-lg)]"
      >
        <p className="text-[14px] text-[var(--color-neutral-700)]">{t("pos.close.hint")}</p>
        <input type="hidden" name="sessionId" value={sessionId} />
        <input
          name="reason"
          type="text"
          required
          minLength={3}
          maxLength={200}
          placeholder={t("pos.close.placeholder")}
          className="input h-12"
        />

        {state.status === "error" ? (
          <p role="alert" className="alert">
            {t(state.messageKey, state.params)}
          </p>
        ) : null}

        <SubmitButton pendingLabel={t("pos.close.pending")} className="btn btn-primary h-12">
          {t("pos.close.confirm")}
        </SubmitButton>
      </form>
    </details>
  );
}

/**
 * ชื่อลูกค้าของบิลซื้อกลับ — ไม่บังคับกรอก
 *
 * อยู่ในแท็บ "บิลที่ส่งแล้ว" ซึ่งเป็นโซนที่ **เลื่อนได้** โดยตั้งใจ ไม่ใช่ในตะกร้า
 * หรือบนหัวจอที่เป็น `flex-none` — ของที่เพิ่มในโซน flex-none จะไปกินพื้นที่ของ
 * โซนที่เลื่อนได้เสมอ (กฎที่ CLAUDE.md บันทึกไว้หลังบั๊ก "รวมทั้งสิ้นหายจากจอ")
 *
 * ปุ่มเดียวใช้ได้ทั้งตั้งชื่อและล้างชื่อ — ส่งช่องว่างมา = ล้าง จึงไม่ต้องมีปุ่มลบ
 * แยกอีกใบให้กดผิด
 */
export function CustomerNameForm({
  sessionId,
  customerName,
  maxLength,
}: {
  sessionId: string;
  customerName: string | null;
  maxLength: number;
}) {
  const { t } = useT();
  const [state, formAction] = useActionState<FormState, FormData>(
    setCustomerNameAction,
    IDLE_FORM_STATE,
  );

  return (
    <form action={formAction} className="panel flex flex-col gap-3 p-4">
      <label className="flex flex-col gap-1">
        <span className="kicker">{t("pos.customerName.label")}</span>
        <input
          name="customerName"
          type="text"
          defaultValue={customerName ?? ""}
          maxLength={maxLength}
          placeholder={t("pos.customerName.placeholder")}
          className="input h-12"
        />
      </label>

      <input type="hidden" name="sessionId" value={sessionId} />

      {state.status === "error" ? (
        <p role="alert" className="alert">
          {t(state.messageKey, state.params)}
        </p>
      ) : null}
      {state.status === "success" ? <p className="kicker">{t(state.messageKey, state.params)}</p> : null}

      <SubmitButton pendingLabel={t("common.saving")} className="btn btn-secondary h-12">
        {t("pos.customerName.save")}
      </SubmitButton>
    </form>
  );
}

/**
 * ย้ายโต๊ะ / รวมบิลกับโต๊ะอื่น (งานค้างจากบทที่ 9)
 *
 * ── ทำไมสองกลุ่ม ไม่ใช่รายชื่อโต๊ะชุดเดียว ──────────────────────────────
 * "ย้ายไปโต๊ะว่าง" กับ "รวมกับโต๊ะที่มีคน" เป็นคนละการกระทำที่กู้คืนต่างกันคนละแบบ:
 * ย้ายผิดโต๊ะแก้ได้ด้วยการย้ายกลับ แต่รวมผิดโต๊ะ **แยกกลับไม่ได้** เพราะของอาจถูก
 * เสิร์ฟ/ยกเลิกไปแล้ว รายชื่อชุดเดียวที่ตัดสินให้เองว่าจะทำอันไหนคือปุ่มที่ทำ
 * สิ่งที่กู้ไม่ได้เมื่อคนกดเผลอเลือกผิดหนึ่งบรรทัด
 *
 * ปุ่มรวมจึงมีขั้นยืนยันที่ **บอกยอดของทั้งสองบิล** ก่อนเสมอ — คนกดต้องเห็นว่า
 * กำลังจะรวมเงินก้อนไหนเข้ากับก้อนไหน ไม่ใช่เห็นแค่ชื่อโต๊ะ
 *
 * ปุ่มบนหัวจอ (2026-12-22 · เดิมพับอยู่ท้ายแท็บ "ออร์เดอร์ที่ส่งแล้ว" ผู้ใช้หาไม่เจอจนนึกว่าไม่มีฟังก์ชันนี้)
 * แผงลอยใต้ปุ่มแบบเดียวกับ `CloseTableForm` · มือถือเหลือไอคอน และแผงกว้างเต็มจอ · รวมบิลอยู่บน ย้ายอยู่ล่าง
 */
export function MoveTableForm({
  sessionId,
  currentTotal,
  currency,
  free,
  occupied,
}: {
  sessionId: string;
  /** ยอดของบิลใบนี้ตอนนี้ — ใช้บอกยอดหลังรวมบนขั้นยืนยัน */
  currentTotal: number;
  currency: Currency;
  free: { id: string; name: string }[];
  occupied: { id: string; name: string; sessionId: string; total: number }[];
}) {
  const { t } = useT();
  const [moveState, moveAction] = useActionState<FormState, FormData>(
    moveTableAction,
    IDLE_FORM_STATE,
  );
  const [mergeState, mergeAction] = useActionState<FormState, FormData>(
    mergeTableAction,
    IDLE_FORM_STATE,
  );

  return (
    <details className="relative">
      <summary
        aria-label={t("pos.move.summary")}
        className="btn btn-secondary h-10 cursor-pointer list-none px-3 text-[15px] whitespace-nowrap sm:px-4 [&::-webkit-details-marker]:hidden"
      >
        <span aria-hidden>⇄</span>
        <span className="hidden sm:inline">{t("pos.move.button")}</span>
      </summary>

      <div className="panel z-30 flex max-h-[70dvh] flex-col gap-4 overflow-y-auto p-4 whitespace-normal shadow-[var(--shadow-lg)] max-sm:fixed max-sm:inset-x-4 max-sm:top-32 sm:absolute sm:top-full sm:right-0 sm:mt-2 sm:w-[24rem]">
        {moveState.status === "error" ? (
          <p role="alert" className="alert">
            {t(moveState.messageKey, moveState.params)}
          </p>
        ) : null}
        {mergeState.status === "error" ? (
          <p role="alert" className="alert">
            {t(mergeState.messageKey, mergeState.params)}
          </p>
        ) : null}

        <div className="flex flex-col gap-2">
          <p className="kicker">{t("pos.merge.title")}</p>

          {occupied.length === 0 ? (
            <p className="text-[14px] text-[var(--color-neutral-700)]">{t("pos.merge.none")}</p>
          ) : (
            occupied.map((target) => (
              <details key={target.id} className="border border-[var(--color-line)] p-3">
                <summary className="cursor-pointer text-[15px]">
                  {t("pos.merge.with", { name: target.name, total: formatMoney(target.total, currency) })}
                </summary>

                <form action={mergeAction} className="flex flex-col gap-3 pt-3">
                  <input type="hidden" name="sessionId" value={sessionId} />
                  <input type="hidden" name="targetSessionId" value={target.sessionId} />

                  {/*
                    ประโยคถูกแบ่งเป็นท่อน ๆ เพื่อให้ตัวหนาอยู่ถูกคำ — ท่อนที่ตามด้วยตัวเลขตัวหนา
                    ต้องจบประโยคด้วยตัวเลขนั้นในทุกภาษา (ทั้งเวียดนามและอังกฤษเป็นแบบนั้นอยู่แล้ว)
                    ยอดจริงคิดใหม่ครั้งเดียวบนยอดรวมตอนคิดเงิน ตัวเลขนี้จึงเป็นค่าประมาณ
                  */}
                  <p className="text-[14px] leading-relaxed">
                    {t("pos.merge.explain", {
                      current: formatMoney(currentTotal, currency),
                      name: target.name,
                      target: formatMoney(target.total, currency),
                    })}{" "}
                    <strong>{formatMoney(currentTotal + target.total, currency)}</strong>
                    <br />
                    {t("pos.merge.warnLead")} <strong>{t("pos.merge.warnStrong")}</strong>{" "}
                    {t("pos.merge.warnTail", { name: target.name })}
                  </p>

                  <SubmitButton
                    pendingLabel={t("pos.merge.pending")}
                    className="btn btn-primary h-12 self-start px-5"
                  >
                    {t("pos.merge.confirm", { name: target.name })}
                  </SubmitButton>
                </form>
              </details>
            ))
          )}
        </div>

        <div className="rule" />

        <div className="flex flex-col gap-2">
          <p className="kicker">{t("pos.move.freeTitle")}</p>

          {free.length === 0 ? (
            <p className="text-[14px] text-[var(--color-neutral-700)]">{t("pos.move.noFree")}</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {free.map((target) => (
                <form key={target.id} action={moveAction}>
                  <input type="hidden" name="sessionId" value={sessionId} />
                  <input type="hidden" name="targetTableId" value={target.id} />

                  <SubmitButton pendingLabel={t("pos.move.pending")} className="btn btn-secondary h-11 px-4">
                    {t("pos.move.to", { name: target.name })}
                  </SubmitButton>
                </form>
              ))}
            </div>
          )}
        </div>
      </div>
    </details>
  );
}

/** ยกเลิกอาหารหนึ่งรายการ — บังคับกรอกเหตุผล แล้วเขียนลง AuditLog */
/**
 * "เสิร์ฟแล้ว" ของบรรทัดที่ครัวทำเสร็จ (READY → SERVED) — บทที่ 8
 *
 * ต้องมีที่นี่ด้วยนอกจากบนจอครัว เพราะจอครัวแสดงเฉพาะของที่ผ่านครัว
 * ของที่หยิบเอง (น้ำเปล่า) ไม่เคยขึ้นจอครัวเลย จึงต้องปิดจากหน้านี้เท่านั้น
 */
export function ServeItemForm({ orderItemId }: { orderItemId: string }) {
  const { t } = useT();
  const [state, formAction] = useActionState<FormState, FormData>(
    posServeItemAction,
    IDLE_FORM_STATE,
  );

  return (
    <form action={formAction} className="flex flex-col items-end gap-1">
      <input type="hidden" name="orderItemId" value={orderItemId} />

      <SubmitButton pendingLabel="..." className="btn btn-secondary h-9 whitespace-nowrap">
        {t("common.served")}
      </SubmitButton>

      {state.status === "error" ? (
        <span role="alert" className="alert text-[12px]">
          {t(state.messageKey, state.params)}
        </span>
      ) : null}
    </form>
  );
}

export function CancelItemForm({ orderItemId }: { orderItemId: string }) {
  const { t } = useT();
  const [state, formAction] = useActionState<FormState, FormData>(
    cancelItemAction,
    IDLE_FORM_STATE,
  );

  return (
    <details className="mt-1">
      <summary className="kicker cursor-pointer text-[var(--color-neutral-600)]">{t("pos.cancel.summary")}</summary>

      <form action={formAction} className="flex flex-col gap-2 pt-2">
        <input type="hidden" name="orderItemId" value={orderItemId} />
        <input
          name="reason"
          type="text"
          required
          minLength={3}
          maxLength={200}
          placeholder={t("pos.cancel.placeholder")}
          className="input"
        />

        {state.status === "error" ? (
          <p role="alert" className="alert">
            {t(state.messageKey, state.params)}
          </p>
        ) : null}

        <SubmitButton pendingLabel={t("pos.cancel.pending")} className="btn btn-secondary h-10 self-start">
          {t("pos.cancel.confirm")}
        </SubmitButton>
      </form>
    </details>
  );
}

/**
 * เพิ่ม/ลด/ลบ ของบรรทัดในตะกร้าที่ยังไม่ส่งเข้าครัว
 *
 * เป็นสองฟอร์มแยกกันแต่ครอบด้วย .stepper ใบเดียว จึงเห็นเป็นกล่องขอบ 2px
 * ชิ้นเดียวตาม design ทั้งที่ข้างในยิงคนละ POST
 */
export function PosLineControls({
  tableId,
  sessionId,
  orderItemId,
  quantity,
}: {
  tableId: string;
  /** บิลใบไหน — จำเป็นเฉพาะจุดขายที่มีหลายบิลเปิดพร้อมกัน (เคาน์เตอร์ซื้อกลับ) */
  sessionId?: string;
  orderItemId: string;
  quantity: number;
}) {
  const { t } = useT();
  const [, formAction] = useActionState<FormState, FormData>(
    posSetLineQuantityAction,
    IDLE_FORM_STATE,
  );

  return (
    <div className="stepper h-[38px] shrink-0">
      <form action={formAction}>
        <input type="hidden" name="sessionId" value={sessionId ?? ""} />
        <input type="hidden" name="tableId" value={tableId} />
        <input type="hidden" name="orderItemId" value={orderItemId} />
        <input type="hidden" name="quantity" value={quantity - 1} />
        <SubmitButton
          pendingLabel="…"
          // ขนาดอยู่ที่ .stepper-remove ใน globals.css — utility text-[13px] แพ้ `all: unset` ของ .stepper button
          className={quantity === 1 ? "stepper-remove" : undefined}
        >
          {quantity === 1 ? t("common.remove") : "−"}
        </SubmitButton>
      </form>

      <span className="stepper-value">{quantity}</span>

      <form action={formAction}>
        <input type="hidden" name="sessionId" value={sessionId ?? ""} />
        <input type="hidden" name="tableId" value={tableId} />
        <input type="hidden" name="orderItemId" value={orderItemId} />
        <input type="hidden" name="quantity" value={quantity + 1} />
        <SubmitButton pendingLabel="…" disabled={quantity >= 99}>
          +
        </SubmitButton>
      </form>
    </div>
  );
}

/** ส่งตะกร้าของโต๊ะเข้าครัวในนามพนักงานที่ล็อกอินอยู่ */
export function PosPlaceOrderForm({
  tableId,
  sessionId,
  itemCount,
  label,
}: {
  tableId: string;
  sessionId?: string;
  itemCount: number;
  label: string;
}) {
  const { t } = useT();
  const [state, formAction] = useActionState<FormState, FormData>(
    posPlaceOrderAction,
    IDLE_FORM_STATE,
  );

  return (
    <form action={formAction} className="flex flex-col gap-2">
      <input type="hidden" name="tableId" value={tableId} />
      <input type="hidden" name="sessionId" value={sessionId ?? ""} />

      {state.status === "error" ? (
        <p role="alert" className="alert">
          {t(state.messageKey, state.params)}
        </p>
      ) : null}

      <SubmitButton
        pendingLabel={t("common.sendingToKitchen")}
        disabled={itemCount === 0}
        className="btn btn-primary btn-block h-[52px] text-base"
      >
        {label}
      </SubmitButton>
    </form>
  );
}
