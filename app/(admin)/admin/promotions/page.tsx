import Link from "next/link";
import { redirect } from "next/navigation";

import type { MessageKey } from "@/lib/i18n/vi";
import type { PromotionStatus } from "@/lib/promotion";
import { promotionSummary } from "@/lib/promotion-summary";
import { canAccessScreen, canManagePromotions } from "@/lib/rbac";
import { prisma } from "@/lib/server/db";
import { getT } from "@/lib/server/locale";
import { listPromotions } from "@/lib/server/promotion-admin";
import { getCurrentStaff } from "@/lib/server/staff-session";

import { PromotionRowActions } from "./_components/promotion-row-actions";

/**
 * รายการโปรโมชัน (spec โปรโมชัน 2026-09-29 §6.1)
 *
 * ทุกคนที่เข้าหลังร้านอ่านได้ (พนักงานต้องรู้ว่าตอนนี้ลดอะไรอยู่) · แก้ได้เฉพาะเจ้าของเชน —
 * ปุ่มซ่อนเป็นแค่ความสะดวก ด่านจริงอยู่ที่ lib/server/promotion-admin.ts
 * ป้ายสถานะคิดตามเวลาของร้านที่ session ทำงานอยู่
 */

const STATUS_KEY: Record<PromotionStatus, MessageKey> = {
  live: "admin.promo.status.live",
  upcoming: "admin.promo.status.upcoming",
  ended: "admin.promo.status.ended",
  off: "admin.promo.status.off",
};

export default async function AdminPromotionsPage() {
  const { t, tc } = await getT();
  const staff = await getCurrentStaff("admin");

  if (!staff || !canAccessScreen(staff.role, "admin")) {
    redirect("/admin/login");
  }

  const [rows, tenant] = await Promise.all([
    listPromotions(staff),
    prisma.tenant.findUniqueOrThrow({ where: { id: staff.branch.tenantId }, select: { menuCurrency: true } }),
  ]);
  const editable = canManagePromotions(staff.role);

  return (
    <main className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-[58px] flex-none flex-wrap items-center justify-between gap-3 border-b border-[var(--color-line)] px-4 py-3 lg:px-6">
        <div className="flex items-baseline gap-3">
          <span className="display text-[19px]">{t("admin.nav.promotions")}</span>
          <span className="kicker">{tc("admin.promo.count", rows.length)}</span>
        </div>

        {editable ? (
          <Link href="/admin/promotions/new" className="btn btn-primary h-10 text-[14px]">
            {t("admin.promo.add")}
          </Link>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 overflow-auto p-4 lg:p-6">
        {rows.length === 0 ? (
          <div className="flex flex-col items-center gap-3 p-10 text-center">
            <p className="display text-[24px]">{t("admin.promo.empty")}</p>
            <p className="max-w-[420px] text-[var(--color-neutral-700)]">{t("admin.promo.emptyDetail")}</p>
          </div>
        ) : (
          <ul className="panel flex flex-col">
            {rows.map((row) => (
              <li
                key={row.id}
                className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-line)] px-4 py-3 last:border-b-0"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="display text-[17px]">{row.name}</span>
                    <span className={`tag ${row.status === "live" ? "tag-accent" : "tag-neutral"}`}>
                      {t(STATUS_KEY[row.status])}
                    </span>
                  </div>
                  <span className="text-[14px] text-[var(--color-neutral-700)]">
                    {promotionSummary(row, t, tenant.menuCurrency)}
                  </span>
                </div>

                {editable ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <PromotionRowActions id={row.id} isActive={row.isActive} />
                    <Link href={`/admin/promotions/${row.id}`} className="btn btn-secondary h-9 text-[13px]">
                      {t("admin.promo.editShort")}
                    </Link>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}
