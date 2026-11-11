import Link from "next/link";
import { redirect } from "next/navigation";

import { branchDisplayName } from "@/lib/branch-name";
import { formatMoney } from "@/lib/money";
import { canAccessScreen, canManageChain } from "@/lib/rbac";
import { MAX_REPORT_DAYS, resolveReportRange } from "@/lib/report-range";
import { getChainComparison, type CompareRow } from "@/lib/server/chain-compare";
import { getT } from "@/lib/server/locale";
import { getCurrentStaff } from "@/lib/server/staff-session";

import { RangePicker } from "../../reports/_components/range-picker";

/**
 * เทียบข้ามร้านของเชน (ขั้นที่ 5b · spec 2026-09-25-plan-chain-compare-design.md)
 *
 * หน้าเดียวเรียงลงมา: ตารางเทียบต่อกลุ่มสกุลเงิน → เมนูขายดีต่อร้าน → เมนู × ร้าน
 *   - **ไม่บวกเงินข้ามสกุล** — ยอดรวมมีแค่ระดับกลุ่ม · จำนวนชิ้นเทียบข้ามสกุลได้
 *   - ตัวเลขมาจาก getSalesReport() ตัวเดียวกับหน้ารายงานของแต่ละร้าน (ต้องตรงกันเสมอ)
 *   - ไม่ live refresh (เหตุผลเดียวกับหน้าเชน: event แยกท่อตามร้าน)
 *   - จอแคบ: แถวของตารางกลายเป็นการ์ด · ตารางเมนู × ร้านเลื่อนในกล่องของตัวเอง (ทั้งหน้าไม่เลื่อนแนวนอน)
 */
export default async function ChainComparePage({
  searchParams,
}: {
  searchParams: Promise<{ preset?: string; from?: string; to?: string }>;
}) {
  const staff = await getCurrentStaff("admin");

  if (!staff || !canAccessScreen(staff.role, "admin")) {
    redirect("/admin/login");
  }

  // ตำแหน่งอื่นถูกพากลับหน้าที่ใช้ได้ (ท่าเดียวกับหน้าเชน)
  if (!canManageChain(staff.role)) {
    redirect("/admin");
  }

  const params = await searchParams;
  const { t, locale } = await getT();
  const todayYmd = new Intl.DateTimeFormat("en-CA", { timeZone: staff.branch.timezone }).format(new Date());
  const resolved = resolveReportRange({ ...params, todayYmd });

  if (!resolved.ok) {
    return (
      <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto p-4 lg:p-8">
        <h1 className="display text-[26px]">{t("admin.compare.title")}</h1>
        <p role="alert" className="alert">
          {t(resolved.errorKey, { days: MAX_REPORT_DAYS })}
        </p>
      </main>
    );
  }

  const range = resolved.range;
  const result = await getChainComparison(staff, range);

  if (!result.ok) {
    redirect("/admin");
  }

  const { groups, items, branches } = result.data;
  const allRows = groups.flatMap((group) => group.rows);
  const hasSales = allRows.some((row) => row.billCount > 0);

  return (
    <main className="flex min-h-0 flex-1 flex-col gap-5 overflow-auto p-4 lg:p-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-3">
          <Link href="/admin/chain" className="kicker underline">
            {t("admin.chain.title")}
          </Link>
          <h1 className="display text-[26px]">{t("admin.compare.title")}</h1>
        </div>
        <p className="kicker whitespace-nowrap">
          {range.fromDay} — {range.toDay}
        </p>
      </div>

      <RangePicker range={range} basePath="/admin/chain/compare" />

      <p className="kicker">{t("admin.compare.localDays")}</p>

      {groups.map((group) => (
        <section key={group.currency} className="panel flex flex-col">
          <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-[var(--color-line)] p-4">
            <h2 className="display text-[17px]">{t("admin.compare.groupTotal", { currency: group.currency })}</h2>
            <span className="flex items-baseline gap-3">
              <span className="kicker">
                {t("admin.reports.bills")} {group.billCount}
              </span>
              <span className="display text-[19px] tabular-nums">{formatMoney(group.revenue, group.currency)}</span>
            </span>
          </div>

          {/* หัวคอลัมน์เฉพาะจอกว้าง — ซ่อนที่ div ครอบ (กฎ specificity ของ app/CLAUDE.md) */}
          <div className="hidden lg:block">
            <div className="grid grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))_minmax(0,2fr)] gap-4 border-b border-[var(--color-divider)] px-4 py-2">
              <span className="kicker">{t("admin.compare.col.restaurant")}</span>
              <span className="kicker text-right">{t("admin.reports.revenue")}</span>
              <span className="kicker text-right">{t("admin.reports.bills")}</span>
              <span className="kicker text-right">{t("admin.reports.averageBill")}</span>
              <span className="kicker text-right">{t("admin.reports.itemsSold")}</span>
              <span className="kicker">{t("admin.compare.col.share")}</span>
            </div>
          </div>

          {group.rows.map((row) => (
            <CompareRowView
              key={row.branchId}
              row={row}
              money={(amount) => formatMoney(amount, group.currency)}
              labels={{
                revenue: t("admin.reports.revenue"),
                bills: t("admin.reports.bills"),
                averageBill: t("admin.reports.averageBill"),
                itemsSold: t("admin.reports.itemsSold"),
                share: t("admin.compare.col.share"),
              }}
            />
          ))}
        </section>
      ))}

      {hasSales ? (
        <>
          <section className="panel flex flex-col gap-3 p-5">
            <h2 className="kicker">{t("admin.compare.topItems")}</h2>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {allRows.map((row) => (
                <div key={row.branchId} className="flex flex-col gap-1">
                  <span className="font-semibold">{row.name}</span>
                  {row.topItems.length === 0 ? (
                    <span className="text-[14px] text-[var(--color-neutral-600)]">{t("admin.compare.nothingSold")}</span>
                  ) : (
                    row.topItems.map((item) => (
                      <span key={item.menuItemId} className="flex items-baseline justify-between gap-3 text-[14px]">
                        <span className="min-w-0 truncate">{item.name}</span>
                        <span className="display tabular-nums">{item.quantity}</span>
                      </span>
                    ))
                  )}
                </div>
              ))}
            </div>
          </section>

          {items.length > 0 ? (
            <section className="panel flex flex-col gap-3 p-5">
              <h2 className="kicker">{t("admin.compare.itemMatrix")}</h2>
              {/* ร้านเยอะ = กว้าง → เลื่อนในกล่องนี้เท่านั้น */}
              <div className="overflow-x-auto">
                <table className="w-full min-w-max text-[14px]">
                  <thead>
                    <tr className="border-b border-[var(--color-divider)]">
                      <th className="kicker py-2 pr-4 text-left">{t("admin.compare.col.item")}</th>
                      {branches.map((branch) => (
                        <th key={branch.id} className="kicker px-3 py-2 text-right whitespace-nowrap">
                          {branchDisplayName(branch, locale)}
                        </th>
                      ))}
                      <th className="kicker py-2 pl-3 text-right">{t("admin.compare.col.total")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((item) => (
                      <tr key={item.menuItemId} className="border-b border-[var(--color-divider)] last:border-b-0">
                        <td className="max-w-[128px] truncate py-2 pr-4 sm:max-w-[240px]">{item.name}</td>
                        {branches.map((branch) => (
                          <td key={branch.id} className="px-3 py-2 text-right tabular-nums">
                            {item.byBranch[branch.id] ?? "—"}
                          </td>
                        ))}
                        <td className="display py-2 pl-3 text-right tabular-nums">{item.total}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}
        </>
      ) : (
        <p className="panel p-6">{t("admin.reports.empty")}</p>
      )}
    </main>
  );
}

/** bp → "12.3%" ด้วยเลขจำนวนเต็ม (ไม่หารเป็นทศนิยม) */
function formatShare(bp: number): string {
  return `${Math.floor(bp / 100)}.${Math.floor((bp % 100) / 10)}%`;
}

function CompareRowView({
  row,
  money,
  labels,
}: {
  row: CompareRow;
  money: (amount: number) => string;
  labels: { revenue: string; bills: string; averageBill: string; itemsSold: string; share: string };
}) {
  const cells: Array<[string, string]> = [
    [labels.revenue, money(row.revenue)],
    [labels.bills, String(row.billCount)],
    [labels.averageBill, money(row.averageBill)],
    [labels.itemsSold, String(row.itemsSold)],
  ];

  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-2 border-b border-[var(--color-divider)] px-4 py-3 last:border-b-0 lg:grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))_minmax(0,2fr)] lg:items-center">
      <span className="col-span-2 font-semibold lg:col-span-1">{row.name}</span>

      {cells.map(([label, value]) => (
        <span key={label} className="flex flex-col lg:items-end">
          {/* ป้ายของการ์ดบนจอแคบ — จอกว้างมีหัวคอลัมน์แล้ว */}
          <span className="lg:hidden">
            <span className="kicker">{label}</span>
          </span>
          <span className="display tabular-nums">{value}</span>
        </span>
      ))}

      <span className="col-span-2 flex items-center gap-3 lg:col-span-1">
        <span className="h-3 flex-1 bg-[var(--color-neutral-200)]">
          <span className="block h-full bg-[var(--color-accent)]" style={{ width: `${row.shareBp / 100}%` }} />
        </span>
        <span className="display w-[56px] flex-none text-right text-[14px] tabular-nums">{formatShare(row.shareBp)}</span>
      </span>
    </div>
  );
}
