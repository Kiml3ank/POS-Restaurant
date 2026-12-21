"use client";

import Image from "next/image";
import { useT } from "@/components/i18n-provider";
import { useActionState, useRef, useState } from "react";

import { SubmitButton } from "@/components/submit-button";
import { IDLE_FORM_STATE, type FormState } from "@/lib/form-state";
import type { Currency } from "@/lib/generated/prisma/enums";
import { formatMoney, formatMoneyDelta, lineTotalOf } from "@/lib/money";
import { groupMinimum, missingGroups, optionsTotal, toggleOption } from "@/lib/option-selection";

/**
 * ฟอร์มเลือกตัวเลือก + จำนวน ก่อนใส่ตะกร้า — ตัวเดียวของจอลูกค้า (QR) และจอ POS (บทที่ 6-7 · 9)
 *
 * ต้องเป็น client component เพราะราคาขยับตามตัวเลือกทันที · กติกาการเลือกอยู่ที่ `lib/option-selection.ts`
 * (required/minSelect/maxSelect จาก DB · server ตรวจซ้ำใน addToCart() เสมอ) · รับ Server Action เป็น prop
 * ให้สองจอยิงคนละด่านสิทธิ์ได้ · `skin` แยกแค่สี/ขนาด ไม่แตะตรรกะ
 *
 * ── หน้าตา (2026-12-21 · รีวิว UI หน้าตัวเลือก) ──────────────────────────────────
 * - ตัวเลือกเป็นช่องสูงเท่ากันในกริดคงที่ (2 คอลัมน์ · มีมากกว่า 2 ตัว = 3 คอลัมน์ตั้งแต่ sm) — เดิมเป็น pill/วงกลมสูงไม่เท่ากัน
 *   ตัวสุดท้ายยืดเต็มแถว · ช่องที่เลือก = พื้นทึบ + ✓ (ไม่ใช่แค่เปลี่ยนสี)
 * - หัวกลุ่ม: ป้าย "บังคับ" + ตัวนับ `0/3` ในกลุ่มที่เลือกได้หลายตัว · ครบเพดาน = ตัวอื่นจาง
 * - **แถบล่างติดจอ** (sticky) จำนวน − 1 + และปุ่มใส่ตะกร้าพร้อมยอดสด — เดิมปุ่มตกขอบจอแท็บเล็ต
 * - กดใส่ตะกร้าทั้งที่ยังขาด = เลื่อนไปกลุ่มแรกที่ขาด + กรอบแดง "เลือกเพิ่มอีก n" (เดิมปุ่มกดไม่ได้เฉย ๆ ไม่บอกว่าขาดอะไร)
 *   · ตั้งใจ **ไม่เลือกค่าเริ่มต้นให้กลุ่มบังคับ** — "บังคับ" แปลว่าต้องถามลูกค้า (เช่นระดับเผ็ด)
 * - หมายเหตุพับไว้หลัง "+ Ghi chú" (ช่องที่อยู่ใน <details> ที่ปิดยังถูกส่งไปกับฟอร์มตามปกติ)
 */

export type OptionGroupView = {
  id: string;
  name: string;
  required: boolean;
  minSelect: number;
  maxSelect: number;
  /** `imageUrl` = รูปกลมบนการ์ด (ท็อปปิงตัดพื้นหลังแล้ว · ระดับเผ็ด/หวานเป็นไอคอน) · null = การ์ดข้อความล้วน */
  modifiers: { id: string; name: string; priceDelta: number; imageUrl?: string | null }[];
};

const SKINS = {
  /** จอลูกค้า (มือถือ · ยังไม่ใช้ design system .pos-skin) */
  default: {
    form: "flex flex-1 flex-col gap-5",
    title: "text-[15px] font-semibold",
    badge: "rounded-full bg-neutral-100 px-2 py-0.5 text-xs font-medium text-neutral-700",
    tile: "rounded-xl border border-neutral-200 bg-white",
    tilePicked: "rounded-xl border border-neutral-900 bg-neutral-900 text-white",
    note: "w-full rounded-lg border border-neutral-300 px-3 py-3 text-base",
    noteToggle: "text-sm font-medium text-neutral-700 underline underline-offset-4",
    alert: "rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700",
    // หน้าลูกค้าเป็น viewportFit cover → เว้นขอบล่างของ iPhone (แถบ home) ใต้ปุ่ม
    footer:
      "sticky bottom-0 -mx-4 mt-auto rounded-t-3xl bg-white px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] shadow-[0_-10px_30px_-14px_rgba(0,0,0,0.3)]",
    stepper: "flex h-12 w-32 flex-none items-center rounded-full border border-neutral-300 sm:w-36",
    submit: "h-12 flex-1 rounded-full bg-neutral-900 px-4 text-center font-semibold text-white",
  },
  /** จอพนักงาน (.pos-skin) — แถบล่างชิดขอบกล่องที่เลื่อนได้ · **กล่องนั้นต้องไม่มี padding ล่าง** (sticky หยุดเหนือ padding
   *  แล้วเนื้อหาโผล่ใต้แถบ — เจอ 2026-12-21) จึงใช้ `px-4 pt-4 lg:px-6 lg:pt-6` ในหน้า POS */
  pos: {
    form: "flex flex-1 flex-col gap-5",
    title: "display text-[16px]",
    badge: "tag tag-neutral",
    tile: "border border-[var(--color-line)] bg-[var(--color-bg)] hover:bg-[var(--color-accent-100)]",
    tilePicked: "border border-[var(--color-accent)] bg-[var(--color-accent)] text-white",
    note: "input h-12",
    noteToggle: "display text-[14px] underline underline-offset-4",
    alert: "alert",
    footer:
      "sticky bottom-0 -mx-4 mt-auto border-t border-[var(--color-line)] bg-[var(--color-bg)] px-4 py-3 lg:-mx-6 lg:px-6",
    stepper:
      "flex h-12 w-32 flex-none items-center rounded-full border border-[var(--color-line)] bg-[var(--color-bg)] sm:w-36",
    submit: "btn btn-primary h-12 flex-1 text-[16px] whitespace-nowrap",
  },
} as const;

export function ItemOptionsForm({
  action,
  hiddenFields,
  basePrice,
  groups,
  currency,
  submitLabel,
  skin = "default",
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  /** ค่าที่ต้องติดไปกับฟอร์มเสมอ เช่น tableCode ของลูกค้า หรือ tableId ของ POS */
  hiddenFields: Record<string, string>;
  basePrice: number;
  groups: OptionGroupView[];
  /** สกุลเงินของสาขา — ต้องส่งมาเสมอ ห้ามเดาเป็นบาท (ดู lib/money.ts) */
  currency: Currency;
  /** ข้อความบนปุ่ม (แปลแล้ว) — ไม่ส่ง = "ใส่ตะกร้า" · ต้องสั้น: อยู่ข้างตัวนับจำนวนในแถบล่างจอ 390px */
  submitLabel?: string;
  skin?: "default" | "pos";
}) {
  const { t } = useT();
  const [state, formAction] = useActionState<FormState, FormData>(action, IDLE_FORM_STATE);
  const [quantity, setQuantity] = useState(1);
  const [selected, setSelected] = useState<Record<string, string[]>>({});
  /** กดใส่ตะกร้าทั้งที่ยังขาด → โชว์กรอบแดงที่กลุ่มที่ขาด (ก่อนกดไม่แดง — ยังไม่ได้ทำอะไรผิด) */
  const [showMissing, setShowMissing] = useState(false);
  const groupRefs = useRef<Record<string, HTMLFieldSetElement | null>>({});

  const style = SKINS[skin];
  const pickedIn = (groupId: string) => selected[groupId] ?? [];
  const missing = missingGroups(groups, selected);
  const needOf = (groupId: string) => missing.find((entry) => entry.id === groupId)?.need ?? 0;

  // basePrice จาก lib/server/menu.ts เป็นราคาหลังโปรแล้ว จึงส่งส่วนลด 0
  const total = lineTotalOf(basePrice, optionsTotal(groups, selected), quantity, 0);

  function toggle(group: OptionGroupView, modifierId: string) {
    setSelected((current) => ({ ...current, [group.id]: toggleOption(group, current[group.id] ?? [], modifierId) }));
  }

  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        if (missing.length === 0) {
          return;
        }

        // ด่านของจอเท่านั้น — server ตรวจซ้ำเสมอ
        event.preventDefault();
        setShowMissing(true);
        const first = groupRefs.current[missing[0].id];
        first?.scrollIntoView({ behavior: "smooth", block: "center" });
        first?.querySelector<HTMLInputElement>("input:not(:disabled)")?.focus({ preventScroll: true });
      }}
      className={style.form}
    >
      {Object.entries(hiddenFields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <input type="hidden" name="quantity" value={quantity} />
      {groups.flatMap((group) =>
        pickedIn(group.id).map((modifierId) => (
          <input key={modifierId} type="hidden" name="modifierId" value={modifierId} />
        )),
      )}

      {groups.map((group) => {
        const picked = pickedIn(group.id);
        const atLimit = group.maxSelect > 1 && picked.length >= group.maxSelect;
        const groupHasImages = group.modifiers.some((modifier) => Boolean(modifier.imageUrl));
        const need = needOf(group.id);
        const flagged = showMissing && need > 0;
        const columns = group.modifiers.length > 2 ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2";

        return (
          <fieldset
            key={group.id}
            ref={(element) => {
              groupRefs.current[group.id] = element;
            }}
            aria-invalid={flagged || undefined}
            className={`flex scroll-mt-24 flex-col gap-2.5 rounded-2xl ${flagged ? "outline-2 outline-offset-[6px] outline-[var(--color-danger,#b3261e)] outline-solid" : ""}`}
          >
            <legend className="mb-2.5 flex w-full items-center gap-2">
              <span className={style.title}>{group.name}</span>
              {flagged ? (
                <span role="alert" className="text-[13px] font-semibold text-[var(--color-danger,#b3261e)]">
                  {t("item.pickMore", { count: need })}
                </span>
              ) : null}
              {/* ป้ายชิดขวาแบบต้นแบบ: "Bắt buộc" + ตัวนับ "0 / 3" */}
              <span className="ml-auto flex items-center gap-1.5">
                {group.required || groupMinimum(group) > 0 ? <span className={style.badge}>{t("item.required")}</span> : null}
                {group.maxSelect > 1 ? (
                  <span className={`tabular-nums ${style.badge}`} aria-label={t("item.upTo", { count: group.maxSelect })}>
                    {picked.length} / {group.maxSelect}
                  </span>
                ) : null}
              </span>
            </legend>

            {/* จอลูกค้า + กลุ่มมีรูป = รายการแบบ "ingredients" ในคลิปของผู้ใช้ (รูปกลม · ชื่อ/ราคา · ปุ่ม + กลมทางขวา → ✓ ดำ)
                จอ POS คงการ์ดตาราง (กดด้วยนิ้วบนแท็บเล็ตเร็วกว่า) */}
            {skin === "default" && groupHasImages ? (
              <div className="flex flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-white">
                {group.modifiers.map((modifier) => {
                  const isPicked = picked.includes(modifier.id);
                  const isBlocked = atLimit && !isPicked;
                  return (
                    <label
                      key={modifier.id}
                      className={`flex cursor-pointer items-center gap-3 border-b border-neutral-100 px-3 py-2.5 transition-colors last:border-b-0 ${
                        isPicked ? "bg-neutral-50" : ""
                      } ${isBlocked ? "cursor-not-allowed opacity-40" : ""}`}
                    >
                      <input
                        type={group.maxSelect === 1 ? "radio" : "checkbox"}
                        name={`group-${group.id}`}
                        checked={isPicked}
                        disabled={isBlocked}
                        onChange={() => toggle(group, modifier.id)}
                        className="peer sr-only"
                      />
                      <span className="flex size-12 flex-none items-center justify-center overflow-hidden rounded-full bg-neutral-50">
                        {modifier.imageUrl ? (
                          <Image src={modifier.imageUrl} alt="" width={96} height={96} className="size-10 object-contain" />
                        ) : null}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-[15px] font-semibold">{modifier.name}</span>
                        {modifier.priceDelta !== 0 ? (
                          <span className="text-[13px] text-neutral-500 tabular-nums">
                            {formatMoneyDelta(modifier.priceDelta, currency)}
                          </span>
                        ) : null}
                      </span>
                      <span
                        aria-hidden
                        className={`flex size-8 flex-none items-center justify-center rounded-full transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 ${
                          isPicked ? "bg-neutral-900 text-white" : "border-2 border-neutral-300 text-neutral-700"
                        }`}
                      >
                        <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round">
                          {isPicked ? <path d="M4.5 10.5l3.5 3.5 7.5-8" /> : <path d="M4 10h12M10 4v12" />}
                        </svg>
                      </span>
                    </label>
                  );
                })}
              </div>
            ) : (
            <div className={`grid gap-2 ${columns}`}>
              {group.modifiers.map((modifier, index) => {
                const isPicked = picked.includes(modifier.id);
                const isBlocked = atLimit && !isPicked;
                // ตัวสุดท้ายที่เหลือเดี่ยวในแถวยืดเต็มแถว — เฉพาะกริด 2 คอลัมน์ (3 คอลัมน์ปล่อยช่องว่างตามแบบ)
                const lastAlone = group.modifiers.length <= 2 ? false : index === group.modifiers.length - 1 && group.modifiers.length % 2 === 1;

                return (
                  <label
                    key={modifier.id}
                    className={`relative flex ${groupHasImages ? "min-h-[116px] py-3" : "h-[64px]"} cursor-pointer flex-col items-center justify-center gap-0.5 rounded-2xl px-3 text-center transition-colors ${
                      isPicked ? style.tilePicked : style.tile
                    } ${isBlocked ? "cursor-not-allowed opacity-40" : ""} ${lastAlone ? "col-span-2 sm:col-span-1" : ""}`}
                  >
                    <input
                      type={group.maxSelect === 1 ? "radio" : "checkbox"}
                      name={`group-${group.id}`}
                      checked={isPicked}
                      disabled={isBlocked}
                      onChange={() => toggle(group, modifier.id)}
                      className="sr-only"
                    />
                    {isPicked ? (
                      <span aria-hidden className="absolute top-1.5 right-2.5 text-[13px] font-bold">
                        ✓
                      </span>
                    ) : null}
                    {modifier.imageUrl ? (
                      // วงขาวรองรูป — รูปตัดพื้นหลังอ่านออกทั้งบนการ์ดขาวและการ์ดที่เลือกแล้ว (พื้นถ่าน)
                      <span className="mb-1 flex size-14 flex-none items-center justify-center overflow-hidden rounded-full bg-white shadow-[0_2px_8px_rgba(0,0,0,0.12)]">
                        <Image src={modifier.imageUrl} alt="" width={112} height={112} className="size-12 object-contain" />
                      </span>
                    ) : null}
                    <span className="line-clamp-1 text-[15px] font-bold">{modifier.name}</span>
                    {modifier.priceDelta !== 0 ? (
                      <span className={`text-[13px] font-semibold tabular-nums whitespace-nowrap ${isPicked ? "" : "opacity-80"}`}>
                        {formatMoneyDelta(modifier.priceDelta, currency)}
                      </span>
                    ) : null}
                  </label>
                );
              })}
            </div>
            )}
          </fieldset>
        );
      })}

      <details className="group">
        <summary className={`cursor-pointer list-none [&::-webkit-details-marker]:hidden ${style.noteToggle}`}>
          {t("item.addNote")}
        </summary>
        <div className="flex flex-col gap-2 pt-3">
          <label htmlFor="note" className={style.title}>
            {t("item.note")}
          </label>
          <input
            id="note"
            name="note"
            type="text"
            maxLength={200}
            placeholder={t("item.notePlaceholder")}
            className={style.note}
          />
        </div>
      </details>

      {state.status === "error" ? (
        <p role="alert" className={style.alert}>
          {t(state.messageKey, state.params)}
        </p>
      ) : null}

      {/* แถบล่างติดจอ — จำนวน + ปุ่มพร้อมยอดสด (ยอดของบรรทัดนี้ ไม่ใช่ยอดบิล) */}
      <div className={`flex items-center gap-3 ${style.footer}`}>
        {/* ตัวนับแบบต้นแบบ: pill เดียวไม่มีเส้นคั่น · เครื่องหมายวาดเป็น SVG — ฟอนต์ Noto Sans Lao ไม่มี "−" (U+2212)
            เบราว์เซอร์ใช้ฟอนต์สำรองที่เล็กกว่า "+" (ผู้ใช้เห็น 2026-12-21) · ไม่ใช้ .stepper ของ design system (มีเส้นคั่น) */}
        <div className={style.stepper}>
          <button
            type="button"
            onClick={() => setQuantity((current) => Math.max(1, current - 1))}
            aria-label={t("item.decrease")}
            disabled={quantity <= 1}
            className="flex h-full flex-1 items-center justify-center rounded-l-full transition-colors hover:bg-black/5 disabled:opacity-35"
          >
            <StepIcon plus={false} />
          </button>
          <span aria-live="polite" className="w-8 flex-none text-center text-[18px] font-bold tabular-nums">
            {quantity}
          </span>
          <button
            type="button"
            onClick={() => setQuantity((current) => Math.min(99, current + 1))}
            aria-label={t("item.increase")}
            disabled={quantity >= 99}
            className="flex h-full flex-1 items-center justify-center rounded-r-full transition-colors hover:bg-black/5 disabled:opacity-35"
          >
            <StepIcon plus />
          </button>
        </div>

        <SubmitButton pendingLabel={t("item.adding")} className={style.submit}>
          {/* จอแคบกว่า sm ใช้คำสั้น — ป้ายเต็ม + ยอดล้นปุ่มที่ 390px (`.btn` padding ลดด้วย utility ไม่ได้) */}
          {/* ข้อความทั้งหมดใน <span> เดียว — `.btn` เป็น inline-flex มี gap: ลูกหลายตัว = ช่องว่างเกินหน้า "·" */}
          <span>
            <span className="sm:hidden">{t("item.add")}</span>
            <span className="hidden sm:inline">{submitLabel ?? t("item.addToCart")}</span>
            {" · "}
            {formatMoney(total, currency)}
          </span>
        </SubmitButton>
      </div>
    </form>
  );
}

/** เครื่องหมาย − / + ขนาดและน้ำหนักเส้นเท่ากันเสมอ (ไม่พึ่งฟอนต์) */
function StepIcon({ plus }: { plus: boolean }) {
  return (
    <svg aria-hidden viewBox="0 0 20 20" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round">
      <path d="M4 10h12" />
      {plus ? <path d="M10 4v12" /> : null}
    </svg>
  );
}
