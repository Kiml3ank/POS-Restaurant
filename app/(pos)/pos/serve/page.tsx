import Link from "next/link";
import { redirect } from "next/navigation";

import { Elapsed } from "@/components/elapsed";
import { LiveRefresh } from "@/components/live-refresh";
import { OrderChime } from "@/components/order-chime";
import { displayOrderNumber } from "@/lib/order-number";
import { canAccessScreen, canServeOrderItem } from "@/lib/rbac";
import { salePointDisplayName, salePointKey } from "@/lib/sale-point";
import { getT } from "@/lib/server/locale";
import { staffLineNames } from "@/lib/server/menu-i18n-lines";
import { getServeQueue } from "@/lib/server/serve-queue";
import { getCurrentStaff } from "@/lib/server/staff-session";

import { ServeOrderButton } from "./serve-order-button";

/**
 * จอพนักงานเสิร์ฟ "อาหารพร้อมเสิร์ฟ" (feedback ผู้ใช้ 2026-11-07)
 *
 * งานของพนักงานเสิร์ฟไม่เหมือนผู้จัดการ: รอครัวกดพร้อม → ยกไปโต๊ะ → กด "Đã phục vụ"
 * · ครัวกดพร้อมบนจอ KDS → event `order_item.status` → หน้านี้โหลดใหม่ → **ดัง + สั่น** (OrderChime tone ready)
 *   (ทำงานเมื่อเปิดหน้านี้ค้างไว้ · ไม่ใช่ push notification ตอนล็อกจอ — ผู้ใช้เลือกแบบนี้)
 * · การ์ดละออร์เดอร์: โต๊ะตัวใหญ่ (อ่านได้ระหว่างเดิน) · เลขบิล · รายการ · รอมาแล้วกี่นาที
 * · ทุกตำแหน่งที่เข้า POS ได้เปิดหน้านี้ได้ · พนักงานเสิร์ฟถูกพามาที่นี่หลังล็อกอิน (`posHomePath()`)
 */
export default async function ServeQueuePage() {
  const { t, tc, locale } = await getT();
  const staff = await getCurrentStaff("pos");

  if (!staff || !canAccessScreen(staff.role, "pos")) {
    redirect("/pos/login");
  }

  const { cards, latestReadyAt } = await getServeQueue(staff.branchId);
  const canServe = canServeOrderItem(staff.role);
  // ชื่อจาน/ตัวเลือกตามภาษาจอ (ทาง ก · 2026-11-25)
  const names = await staffLineNames(
    staff.branch.tenantId,
    cards.flatMap((card) =>
      card.items.map((item) => ({ menuItemId: item.menuItemId, modifierIds: item.modifierRefs.map((modifier) => modifier.modifierId) })),
    ),
    locale,
  );

  return (
    <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto p-4 lg:p-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <span className="kicker">{tc("serve.count", cards.length)}</span>
          <h1 className="display text-[28px]">{t("serve.title")}</h1>
        </div>
        <div className="flex items-center gap-3">
          <LiveRefresh src="/api/realtime?screen=pos" className="text-[var(--color-accent-700)]" />
          {/* เสียง+สั่นเมื่อมีของพร้อมใหม่ — ปุ่มปิดเสียงบนหัวจอ POS ใช้ค่าเดียวกัน */}
          <OrderChime at={latestReadyAt} tone="ready" />
        </div>
      </div>

      <p className="text-[13px] text-[var(--color-neutral-700)]">{t("serve.soundHint")}</p>

      {cards.length === 0 ? (
        // ว่าง = ภาพฝาครอบอาหารโยกเบา ๆ + ประกายลอย (2026-12-21 · ผู้ใช้: จอนี้เรียบไป) · CSS `.serve-empty-*` ใน globals.css
        <div className="panel flex flex-col items-center gap-3 px-6 py-12 text-center">
          <svg viewBox="0 0 160 120" className="serve-empty-cloche mb-2 h-28 w-auto text-[var(--color-neutral-900)]" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path className="serve-empty-spark" style={{ animationDelay: "0s" }} d="M30 30v10M25 35h10" />
            <path className="serve-empty-spark" style={{ animationDelay: "0.6s" }} d="M132 22v10M127 27h10" />
            <path className="serve-empty-spark" style={{ animationDelay: "1.2s" }} d="M118 56v8M114 60h8" />
            <g className="serve-empty-dome">
              <circle cx="80" cy="34" r="6" />
              <path d="M36 86c0-24 20-44 44-44s44 20 44 44z" fill="var(--color-neutral-100)" />
            </g>
            <path d="M24 90h112" />
            <path d="M52 100h56" opacity="0.4" />
          </svg>
          <p className="display text-[20px]">{t("serve.emptyTitle")}</p>
          <p className="max-w-[44ch] text-[14px] text-[var(--color-neutral-700)]">{t("serve.emptyDetail")}</p>
          <Link href="/pos" className="btn btn-secondary mt-2 h-11">
            {t("pos.module.tables")}
          </Link>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {cards.map((card) => (
            // การ์ดใหม่ที่ครัวเพิ่งส่งมา "หล่น" เข้ามา (key เดิมไม่เล่นซ้ำตอนรีเฟรช — React คงตัวเดิมไว้)
            <li key={card.orderId} className="serve-card-in panel flex flex-col">
              <div className="flex items-start justify-between gap-3 border-b border-[var(--color-line)] px-5 py-4">
                <div className="flex min-w-0 flex-col">
                  <span className="display truncate text-[26px]">
                    {card.salePoint
                      ? salePointDisplayName(card.salePoint, card.serviceSession, t)
                      : t(salePointKey("DELIVERY"))}
                  </span>
                  <span className="kicker tabular-nums">{displayOrderNumber(staff.branch.code, card.orderNumber)}</span>
                </div>
                <span className="display text-[17px] whitespace-nowrap">
                  <Elapsed since={card.readySince} initialMinutes={card.waitedMinutes} />
                </span>
              </div>

              <ul className="flex flex-1 flex-col gap-2 px-5 py-4">
                {card.items.map((item) => (
                  <li key={item.id} className="flex flex-col">
                    <span className="display text-[17px]">
                      {item.quantity}× {names.item(item.menuItemId, item.name)}
                    </span>
                    {item.modifiers.length > 0 ? (
                      <span className="text-[13px] text-[var(--color-neutral-700)]">{item.modifierRefs.map((modifier) => names.modifier(modifier.modifierId, modifier.name)).join(" · ")}</span>
                    ) : null}
                    {item.note ? (
                      <span className="text-[13px] text-[var(--color-accent-700)]">{t("common.note", { note: item.note })}</span>
                    ) : null}
                  </li>
                ))}
              </ul>

              {canServe ? (
                <div className="px-5 pb-5">
                  <ServeOrderButton orderId={card.orderId} />
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
