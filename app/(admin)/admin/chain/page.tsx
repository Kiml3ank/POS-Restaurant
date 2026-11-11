import Link from "next/link";
import { redirect } from "next/navigation";

import { branchDisplayName } from "@/lib/branch-name";
import { formatMoney } from "@/lib/money";
import { canAccessScreen, canManageChain } from "@/lib/rbac";
import { getChainOverview } from "@/lib/server/chain";
import { getT } from "@/lib/server/locale";
import { getCurrentStaff } from "@/lib/server/staff-session";

import { SwitchBranchForm } from "./_components/chain-forms";

/**
 * ภาพรวมเชน (ก้อนเชน · spec §5.6) — ยอดวันนี้ของทุกสาขาในหน้าเดียว + ทางเข้าเพิ่ม/สลับสาขา
 *
 * ── สิ่งที่หน้านี้ตั้งใจไม่ทำ ─────────────────────────────────────────────
 *   - **ไม่ live refresh** — event แยกท่อตามสาขา หน้านี้ต้องฟังทุกท่อพร้อมกัน จึงบอกเวลาที่โหลดแทน
 *   - **ไม่บวกยอดข้ามสกุลเงิน** — ฿ กับ ₫ บวกกันไม่ได้ ยอดรวมหนึ่งบรรทัดต่อสกุล
 *   - รายงานช่วงวันที่ข้ามร้านอยู่ที่ `/admin/chain/compare` (ขั้นที่ 5b — เดิม spec เชน §6 ตัดสินว่าไม่ทำ
 *     แต่ feedback อาจารย์รอบสองขอ) · หน้านี้คงเป็น "วันนี้" อย่างเดียว
 *
 * ตำแหน่งที่ไม่ใช่เจ้าของเชนถูกพากลับ `/admin` ไม่ใช่ขึ้นว่า "ไม่มีสิทธิ์" (ท่าเดียวกับหน้าสรุปวันนี้)
 */
export default async function ChainPage() {
  const { t, tc, locale } = await getT();
  const staff = await getCurrentStaff("admin");

  if (!staff || !canAccessScreen(staff.role, "admin")) {
    redirect("/admin/login");
  }

  if (!canManageChain(staff.role)) {
    redirect("/admin");
  }

  const result = await getChainOverview(staff);

  if (!result.ok) {
    redirect("/admin");
  }

  const { tenant, branches, totalsByCurrency } = result.data;
  const loadedAt = new Intl.DateTimeFormat("en-GB", {
    timeZone: staff.branch.timezone,
    timeStyle: "short",
  }).format(new Date());

  return (
    <main className="flex min-h-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-line)] px-4 py-3 lg:px-6">
        <div className="flex min-w-0 items-baseline gap-3">
          <span className="display text-[19px] whitespace-nowrap">{t("admin.chain.title")}</span>
          <span className="kicker truncate">{tenant.name}</span>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link href="/admin/chain/compare" className="btn btn-secondary h-10 text-[14px] whitespace-nowrap">
            {t("admin.chain.compareLink")}
          </Link>
          <Link href="/admin/chain/new" className="btn btn-primary h-10 text-[14px] whitespace-nowrap">
            {t("admin.chain.add")}
          </Link>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-auto p-4 lg:p-6">
        <div className="mx-auto flex w-full max-w-[900px] flex-col gap-5">
          <div className="grid gap-5 sm:grid-cols-2">
            <section className="panel flex flex-col gap-2 p-5">
              <span className="kicker">{t("admin.chain.slug")}</span>
              <code className="display text-[22px] break-all">{tenant.slug}</code>
              <p className="kicker">{t("admin.chain.slugHint")}</p>
            </section>

            <section className="panel flex flex-col gap-3 p-5">
              <span className="kicker">{t("admin.chain.totals")}</span>
              {totalsByCurrency.map((total) => (
                <div key={total.currency} className="flex flex-wrap items-baseline justify-between gap-3">
                  <span className="kicker">{tc("admin.dash.billCount", total.billCount)}</span>
                  <span className="display text-[24px] tabular-nums">
                    {formatMoney(total.salesTotal, total.currency)}
                  </span>
                </div>
              ))}
              <p className="kicker">{t("admin.chain.loadedAt", { time: loadedAt })}</p>
            </section>
          </div>

          <ul className="flex flex-col gap-4">
            {branches.map((branch) => (
              <li key={branch.id} className="panel flex flex-col gap-4 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <span className="flex min-w-0 flex-col gap-1">
                    <span className="display text-[17px]">{branchDisplayName(branch, locale)}</span>
                    <span className="kicker">
                      {branch.code} · {branch.currency} · {branch.timezone}
                    </span>
                  </span>

                  {branch.isCurrent ? (
                    <span className="tag tag-solid whitespace-nowrap">{t("admin.chain.current")}</span>
                  ) : (
                    <SwitchBranchForm branchId={branch.id} />
                  )}
                </div>

                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                  <Stat
                    label={t("admin.dash.sales")}
                    value={formatMoney(branch.salesTotal, branch.currency)}
                    hint={tc("admin.dash.billCount", branch.billCount)}
                  />
                  <Stat
                    label={t("admin.dash.openBills")}
                    value={`${branch.openBills}`}
                    hint={t(branch.hasOpenShift ? "admin.chain.shiftOpen" : "admin.chain.shiftClosed")}
                  />
                  <Stat label={t("admin.chain.tables")} value={`${branch.tableCount}`} />
                  <Stat
                    label={t("admin.chain.menuStaff")}
                    value={`${branch.menuItemCount} · ${branch.staffCount}`}
                  />
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </main>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="kicker">{label}</span>
      <span className="display truncate text-[20px] tabular-nums">{value}</span>
      {hint ? <span className="kicker">{hint}</span> : null}
    </div>
  );
}
