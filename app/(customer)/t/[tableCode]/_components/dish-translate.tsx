"use client";

import { useState } from "react";

import { useT } from "@/components/i18n-provider";
import { DISH_LANGUAGE_LABEL, DISH_LANGUAGE_TAG, type DishLanguage } from "@/lib/menu-i18n";

/**
 * ปุ่ม "แปลเมนู" บนหน้าจาน (feedback อาจารย์ 2026-11-07 ข้อ 5)
 *
 * แปล **เฉพาะจานนี้** ไม่แปลทั้งหน้า — หน้าจอยังเป็น vi/en ตามปุ่มภาษา · ลูกค้าต่างชาติกดภาษาตัวเอง
 * (ไทย · ลาว · จีน · เกาหลี) แล้วเห็นชื่อ/คำอธิบายจานนั้นใต้ชื่อเดิม
 * · แสดงเฉพาะภาษาที่ร้านบันทึกคำแปลไว้แล้ว (`dishTranslations()`) · ไม่มีเลย = ไม่มีปุ่ม
 * · ไม่เรียก AI ตอนลูกค้ากด — ข้อความมากับหน้า (เร็ว · ไม่มีค่าใช้จ่าย · ไม่พังเมื่อ AI ล่ม)
 */
export function DishTranslate({
  translations,
}: {
  translations: { lang: DishLanguage; name: string; description: string | null }[];
}) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<DishLanguage>(translations[0]?.lang ?? "th");

  if (translations.length === 0) {
    return null;
  }

  const current = translations.find((entry) => entry.lang === selected) ?? translations[0];

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex w-fit items-center gap-1 rounded-full px-2 py-1 text-xs font-medium text-neutral-500 underline-offset-2 hover:underline"
      >
        <GlobeIcon />
        {t("customer.translate.button")}
      </button>
    );
  }

  return (
    // ผู้ใช้ลองบนมือถือแล้วหาปุ่มปิดไม่เจอ (ลิงก์ตัวเล็กหลังชิปภาษา · 2026-12-21) → ปุ่ม ✕ วงกลมมุมขวาบนแยกจากแถวชิป
    <div className="relative flex w-full flex-col gap-3 rounded-2xl border border-neutral-200 bg-white p-3 pr-12 text-left">
      <button
        type="button"
        onClick={() => setOpen(false)}
        aria-label={t("customer.translate.close")}
        title={t("customer.translate.close")}
        className="absolute top-2 right-2 flex size-9 items-center justify-center rounded-full bg-neutral-100 text-neutral-700"
      >
        <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
      <div className="flex flex-wrap items-center gap-2">
        {translations.map((entry) => (
          <button
            key={entry.lang}
            type="button"
            lang={DISH_LANGUAGE_TAG[entry.lang]}
            aria-pressed={entry.lang === current.lang}
            onClick={() => setSelected(entry.lang)}
            className={`rounded-full border px-3 py-1 text-sm ${
              entry.lang === current.lang
                ? "border-neutral-900 bg-neutral-900 text-white"
                : "border-neutral-300 bg-white text-neutral-700"
            }`}
          >
            {DISH_LANGUAGE_LABEL[entry.lang]}
          </button>
        ))}
      </div>

      <div lang={DISH_LANGUAGE_TAG[current.lang]} className="flex flex-col gap-1">
        <p className="text-lg font-semibold">{current.name}</p>
        {current.description ? <p className="text-sm text-neutral-600">{current.description}</p> : null}
      </div>
    </div>
  );
}

function GlobeIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.8-9s1.3-6.5 3.8-9z" strokeLinejoin="round" />
    </svg>
  );
}
