"use client";

import Link from "next/link";
import { useState } from "react";

import { Elapsed } from "@/components/elapsed";
import { useT } from "@/components/i18n-provider";

/**
 * ลูกลอย "โต๊ะเรียกเช็คบิล" บนทุกหน้าของจอ POS (2026-09-26 · ผู้ใช้ขอ: ป้ายบนการ์ดโต๊ะเห็นเฉพาะคนที่อยู่หน้าผังโต๊ะ)
 *
 * ข้อมูลมาจาก `getBillRequests()` ใน layout — component นี้ไม่ถือ state ของข้อมูลเลย (มีแค่ พับ/กาง)
 * อัปเดตเองเพราะ `router.refresh()` ของ `<LiveRefresh>` ในแต่ละหน้าวาด layout ใหม่ด้วย · รับเงินแล้วรอบปิด = หายเอง
 *
 * ตำแหน่ง: จอกว้างมุมซ้ายล่างเหนือกล่อง "ตำแหน่ง" ของแถบข้าง (`bottom-28` · ไม่ทับตะกร้า/ปุ่มส่งครัวทางขวา) ·
 * จอแคบชิดขวากลางจอ (ไม่ทับหัวจอ แถบตะกร้า และแถบโมดูลด้านล่าง)
 * · นาทีที่รอ: `<Elapsed>` (ตัวเดียวกับจอครัว) รอบแรกใช้ค่าจาก server แล้วเดินเอง — ไม่ hydration mismatch
 */
export function BillRequestBubble({
  requests,
}: {
  requests: { key: string; href: string; label: string; since: number; waitedMinutes: number }[];
}) {
  const { t } = useT();
  const [open, setOpen] = useState(false);

  if (requests.length === 0) {
    return null;
  }

  return (
    <div
      data-print-hide
      className="fixed top-1/2 right-3 z-40 -translate-y-1/2 lg:top-auto lg:right-auto lg:bottom-28 lg:left-4 lg:translate-y-0"
    >
      {open ? (
        <div
          id="bill-request-list"
          className="panel absolute right-full mr-3 w-64 -translate-y-1/2 p-3 shadow-[var(--shadow-lg)] lg:right-auto lg:bottom-full lg:left-0 lg:mr-0 lg:mb-3 lg:translate-y-0"
        >
          <p className="kicker mb-2 px-2">{t("pos.billBubble.title")}</p>
          <ul className="flex flex-col gap-1">
            {requests.map((request) => (
              <li key={request.key}>
                <Link
                  href={request.href}
                  onClick={() => setOpen(false)}
                  className="flex items-center justify-between gap-3 rounded-[var(--radius-sm)] px-3 py-2.5 transition-colors hover:bg-[var(--color-neutral-200)]"
                >
                  <span className="display text-[15px]">{request.label}</span>
                  <span className="kicker whitespace-nowrap">
                    <Elapsed since={request.since} initialMinutes={request.waitedMinutes} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls="bill-request-list"
        aria-label={t("pos.billBubble.open", { count: requests.length })}
        className="relative flex size-14 items-center justify-center rounded-full bg-[var(--color-accent)] text-white shadow-[var(--shadow-lg)] transition-transform active:scale-95"
      >
        {/* ใบเสร็จ (เส้นล้วน สีตามตัวอักษร) */}
        <svg aria-hidden viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3z" />
          <path d="M9 8h6M9 12h6M9 16h3" />
        </svg>

        {/* จำนวนโต๊ะ + วงกระพริบตอนพับอยู่ — ดึงสายตาจากหางตาโดยไม่ต้องเล่นเสียง
            ไม่ใช้สีแดง: ระบบนี้สงวนแดงไว้ให้ error เท่านั้น (app/CLAUDE.md) · โต๊ะเรียกเช็คบิลคือเรื่องปกติที่ต้องรีบ ไม่ใช่ความผิดพลาด */}
        <span className="absolute -top-1 -right-1 flex size-6 items-center justify-center">
          {!open ? <span className="absolute inset-0 animate-ping rounded-full bg-[var(--color-accent)] opacity-50" /> : null}
          <span className="relative flex size-6 items-center justify-center rounded-full border-2 border-[var(--color-accent)] bg-[var(--color-bg)] text-[12px] font-extrabold text-[var(--color-text)]">
            {requests.length}
          </span>
        </span>
      </button>
    </div>
  );
}
