import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { branchClock } from "@/lib/branch-clock";
import { canAccessScreen, canManagePromotions } from "@/lib/rbac";
import { getT } from "@/lib/server/locale";
import { getPromotionForEdit, getPromotionFormOptions } from "@/lib/server/promotion-admin";
import { getCurrentStaff } from "@/lib/server/staff-session";

import { PromotionForm } from "../_components/promotion-form";

/**
 * สร้าง (`/admin/promotions/new`) / แก้ (`/admin/promotions/<id>`) โปรโมชัน — เจ้าของเชนเท่านั้น
 * ตำแหน่งอื่นกลับไปหน้ารายการ (อ่านได้ที่นั่น) ไม่ใช่ขึ้นว่าไม่มีสิทธิ์
 */
export default async function PromotionEditPage({ params }: { params: Promise<{ id: string }> }) {
  const { t } = await getT();
  const staff = await getCurrentStaff("admin");

  if (!staff || !canAccessScreen(staff.role, "admin")) {
    redirect("/admin/login");
  }

  if (!canManagePromotions(staff.role)) {
    redirect("/admin/promotions");
  }

  const { id } = await params;
  const creating = id === "new";
  const [promotion, options] = await Promise.all([
    creating ? Promise.resolve(null) : getPromotionForEdit(staff, id),
    getPromotionFormOptions(staff),
  ]);

  if (!creating && !promotion) {
    notFound();
  }

  return (
    <main className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-[58px] flex-none flex-wrap items-center justify-between gap-3 border-b border-[var(--color-line)] px-4 py-3 lg:px-6">
        <span className="display text-[19px]">{t(creating ? "admin.promo.new" : "admin.promo.edit")}</span>
        <Link href="/admin/promotions" className="underline underline-offset-4">
          {t("common.cancel")}
        </Link>
      </div>

      <div className="min-h-0 flex-1 overflow-auto p-4 lg:p-6">
        <div className="mx-auto max-w-[720px]">
          <PromotionForm
            promotion={promotion}
            options={options}
            today={branchClock(staff.branch.timezone).dayKey}
          />
        </div>
      </div>
    </main>
  );
}
