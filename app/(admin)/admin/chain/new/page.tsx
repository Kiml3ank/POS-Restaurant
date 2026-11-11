import Link from "next/link";
import { redirect } from "next/navigation";

import { branchDisplayName } from "@/lib/branch-name";
import { canAccessScreen, canManageChain } from "@/lib/rbac";
import { getT } from "@/lib/server/locale";
import { getCurrentStaff } from "@/lib/server/staff-session";

import { CreateBranchForm } from "../_components/chain-forms";

/**
 * เพิ่มสาขาในเชน (ก้อนเชน · spec §5.5)
 *
 * ฟอร์มสั้นโดยตั้งใจ — อัตราภาษี/ค่าบริการคัดลอกจากสาขาที่กำลังดู แล้วแก้ทีหลังที่หน้าตั้งค่า
 * (ฟอร์มภาษีเต็มมีอยู่แล้วที่ /admin/settings ไม่สร้างชุดที่สอง)
 */
export default async function NewBranchPage() {
  const { t, locale } = await getT();
  const staff = await getCurrentStaff("admin");

  if (!staff || !canAccessScreen(staff.role, "admin")) {
    redirect("/admin/login");
  }

  if (!canManageChain(staff.role)) {
    redirect("/admin");
  }

  return (
    <main className="flex min-h-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-line)] px-4 py-3 lg:px-6">
        <span className="display text-[19px]">{t("admin.chain.newTitle")}</span>
        <Link href="/admin/chain" className="kicker whitespace-nowrap">
          ‹ {t("admin.chain.title")}
        </Link>
      </header>

      <div className="min-h-0 flex-1 overflow-auto p-4 lg:p-6">
        <div className="panel mx-auto flex w-full max-w-[640px] flex-col gap-4 p-5">
          <p className="kicker">{t("admin.chain.newNote", { branch: branchDisplayName(staff.branch, locale) })}</p>
          <CreateBranchForm defaultCurrency={staff.branch.currency} defaultTimezone={staff.branch.timezone} />
        </div>
      </div>
    </main>
  );
}
