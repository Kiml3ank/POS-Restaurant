import "server-only";

import type { Currency } from "@/lib/generated/prisma/enums";
import type { MessageKey } from "@/lib/i18n/vi";
import { canManageChain } from "@/lib/rbac";
import type { ReportRange } from "@/lib/report-range";
import { prisma } from "@/lib/server/db";
import { getSalesReport } from "@/lib/server/reports";
import type { CurrentStaff } from "@/lib/server/staff-session";

/**
 * รายงานเทียบข้ามร้านของเชน (ขั้นที่ 5b · spec 2026-09-25-plan-chain-compare-design.md)
 *
 * ── ตัวเลขต่อร้านมาจาก `getSalesReport()` ตัวเดิม ───────────────────────────
 * ห้ามเขียน query ยอดชุดใหม่ — หน้านี้กับหน้ารายงานของร้านนั้นต้องได้ตัวเลขเดียวกันเสมอ
 * (ยอดจาก `Payment` · ชิ้นจากบิลที่จ่ายแล้วในช่วง) · query ต่อร้าน N รอบ ยอมรับได้สำหรับเชนหลักสิบร้าน
 *
 * ── วันของแต่ละร้านคิดตามเวลาร้านนั้น ────────────────────────────────────────
 * สตริงวันเดียวกันส่งเข้า `getSalesReport(…, branch.timezone)` ของแต่ละร้าน (กติกาเดียวกับหน้าเชน)
 *
 * ── ห้ามบวกเงินข้ามสกุล ─────────────────────────────────────────────────────
 * ₫ กับ ฿ บวกกันไม่ได้ → จัดกลุ่มตามสกุล ยอดรวมมีแค่ระดับกลุ่ม · จำนวนชิ้นเทียบข้ามสกุลได้ (ไม่ใช่เงิน)
 */

export const COMPARE_TOP_ITEMS = 3;
export const COMPARE_ITEM_ROWS = 10;

export type CompareRow = {
  branchId: string;
  code: string;
  name: string;
  timezone: string;
  revenue: number;
  billCount: number;
  averageBill: number;
  itemsSold: number;
  /** สัดส่วนยอดในกลุ่มสกุลเดียวกัน หน่วย basis points (จำนวนเต็ม) · กลุ่มยอด 0 = 0 */
  shareBp: number;
  topItems: Array<{ menuItemId: string; name: string; quantity: number }>;
};

export type CompareGroup = { currency: Currency; revenue: number; billCount: number; rows: CompareRow[] };

export type CompareItem = { menuItemId: string; name: string; total: number; byBranch: Record<string, number> };

export async function getChainComparison(
  actor: CurrentStaff,
  range: ReportRange,
): Promise<
  | { ok: false; errorKey: MessageKey }
  | { ok: true; data: { groups: CompareGroup[]; items: CompareItem[]; branches: Array<{ id: string; code: string; name: string }> } }
> {
  if (!canManageChain(actor.role)) {
    return { ok: false, errorKey: "error.cannot_manage_chain" };
  }

  const branches = await prisma.branch.findMany({
    where: { tenantId: actor.tenantId, isActive: true },
    orderBy: { code: "asc" },
    select: { id: true, code: true, name: true, translations: true, currency: true, timezone: true },
  });

  const reports = await Promise.all(
    branches.map(async (branch) => ({ branch, report: await getSalesReport(branch.id, range, branch.timezone) })),
  );

  // ── กลุ่มตามสกุลเงิน ──────────────────────────────────────────────────
  const byCurrency = new Map<Currency, typeof reports>();
  for (const entry of reports) {
    byCurrency.set(entry.branch.currency, [...(byCurrency.get(entry.branch.currency) ?? []), entry]);
  }

  const groups: CompareGroup[] = [...byCurrency.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([currency, entries]) => {
      const revenue = entries.reduce((sum, { report }) => sum + report.revenue, 0);
      const billCount = entries.reduce((sum, { report }) => sum + report.billCount, 0);

      return {
        currency,
        revenue,
        billCount,
        rows: entries.map(({ branch, report }) => ({
          branchId: branch.id,
          code: branch.code,
          name: branch.name,
          timezone: branch.timezone,
          revenue: report.revenue,
          billCount: report.billCount,
          averageBill: report.averageBill,
          itemsSold: report.itemsSold,
          // จำนวนเต็มเสมอ (กฎเงิน) · ปัดลง ผลรวมในกลุ่มจึงไม่เกิน 10000
          shareBp: revenue > 0 ? Math.floor((report.revenue * 10000) / revenue) : 0,
          // byItem เรียงชิ้นมากไปน้อยมาแล้ว
          topItems: report.byItem
            .slice(0, COMPARE_TOP_ITEMS)
            .map(({ menuItemId, name, quantity }) => ({ menuItemId, name, quantity })),
        })),
      };
    });

  // ── เมนู × ร้าน ───────────────────────────────────────────────────────
  const itemBuckets = new Map<string, CompareItem & { bestQuantity: number }>();
  for (const { branch, report } of reports) {
    for (const row of report.byItem) {
      const bucket = itemBuckets.get(row.menuItemId) ?? {
        menuItemId: row.menuItemId,
        name: row.name,
        total: 0,
        byBranch: {},
        bestQuantity: 0,
      };
      bucket.total += row.quantity;
      bucket.byBranch[branch.id] = row.quantity;
      // ชื่อ snapshot ของร้านที่ขายตัวนี้มากที่สุด (ร้านอาจตั้งชื่อ/ภาษาต่างกัน)
      if (row.quantity > bucket.bestQuantity) {
        bucket.bestQuantity = row.quantity;
        bucket.name = row.name;
      }
      itemBuckets.set(row.menuItemId, bucket);
    }
  }

  const items = [...itemBuckets.values()]
    .sort((a, b) => b.total - a.total || (a.menuItemId < b.menuItemId ? -1 : a.menuItemId > b.menuItemId ? 1 : 0))
    .slice(0, COMPARE_ITEM_ROWS)
    .map(({ menuItemId, name, total, byBranch }) => ({ menuItemId, name, total, byBranch }));

  return {
    ok: true,
    data: {
      groups,
      items,
      branches: branches.map(({ id, code, name }) => ({ id, code, name })),
    },
  };
}
