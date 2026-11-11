import "server-only";

import type { Currency } from "@/lib/generated/prisma/enums";
import type { MessageParams } from "@/lib/i18n/translate";
import type { MessageKey } from "@/lib/i18n/vi";
import { CURRENCIES } from "@/lib/money";
import { DOCUMENT_SERIES } from "@/lib/receipt";
import { canManageChain } from "@/lib/rbac";
import { branchTodayRangeUtc } from "@/lib/server/branch-time";
import { clientIp } from "@/lib/server/client-ip";
import { paidTodayWhere } from "@/lib/server/dashboard";
import { prisma } from "@/lib/server/db";
import { resolveBranchMenu } from "@/lib/server/menu-resolve";
import type { MenuBranch } from "@/lib/server/menu-scope";
import { invalidTimezone } from "@/lib/server/settings";
import type { CurrentStaff } from "@/lib/server/staff-session";
import { SESSION_REVOKE_REASONS, createStaffSession } from "@/lib/server/staff-session-store";

/**
 * เชน — ภาพรวมทุกสาขา · เพิ่มสาขา · สลับสาขาที่กำลังจัดการ (ก้อนเชน · spec §5.4-5.6)
 *
 * **ไม่แตะ cookie** — ตัวที่เขียน cookie ของการสลับสาขาอยู่ที่ `switchBranch()` ใน
 * staff-session.ts (ท่าเดียวกับ staff-session-store.ts) smoke จึงเรียกทุกฟังก์ชันตรงได้
 *
 * ทุกฟังก์ชันตรวจ `canManageChain()` เองเสมอ และทุก query กรอง `actor.tenantId`
 * — id สาขาที่มาจากฟอร์มเชื่อไม่ได้ ต้องพิสูจน์ว่าอยู่เชนเดียวกันก่อนใช้
 */

function fail(errorKey: MessageKey, params?: MessageParams) {
  return { ok: false as const, errorKey, params };
}

/** รหัสสาขาไปอยู่ในเลขใบเสร็จ (`Q7-00000001`) จึงจำกัดตัวอักษรให้พิมพ์ลงกระดาษแล้วอ่านออก */
const BRANCH_CODE_PATTERN = /^[A-Z0-9-]{2,10}$/;

function isCurrency(value: string): value is Currency {
  return Object.hasOwn(CURRENCIES, value);
}

export async function getChainOverview(actor: CurrentStaff) {
  if (!canManageChain(actor.role)) {
    return fail("error.cannot_manage_chain");
  }

  const [tenant, branches] = await Promise.all([
    prisma.tenant.findUniqueOrThrow({ where: { id: actor.tenantId }, select: { name: true, slug: true } }),
    prisma.branch.findMany({
      where: { tenantId: actor.tenantId, isActive: true },
      orderBy: { code: "asc" },
      select: { id: true, code: true, name: true, translations: true, currency: true, timezone: true },
    }),
  ]);

  /**
   * query ต่อสาขา N รอบ — ยอมรับได้สำหรับเชนหลักสิบสาขา (จดไว้ใน spec §9)
   * "วันนี้" ของแต่ละสาขาคิดตาม timezone ของสาขานั้นเอง ไม่ใช่ของสาขาที่กำลังดู
   */
  const rows = await Promise.all(
    branches.map(async (branch) => {
      const today = branchTodayRangeUtc(branch.timezone);

      const [sales, openBills, openShifts, tableCount, menuItemCount, staffCount] = await Promise.all([
        prisma.payment.aggregate({
          where: paidTodayWhere(branch.id, today),
          _sum: { grandTotal: true },
          _count: { _all: true },
        }),
        prisma.serviceSession.count({ where: { branchId: branch.id, status: "OPEN" } }),
        prisma.shift.count({ where: { branchId: branch.id, status: "OPEN" } }),
        prisma.salePoint.count({ where: { branchId: branch.id, isActive: true } }),
        // นับเมนูที่ "ขายได้จริง" ในร้านนั้น (เมนูเชน + ของร้าน · ไม่นับของหมด/ไม่มีครัว/ไม่มีราคา)
        // ไม่ใช่จำนวนแถว — เมนูเชนแถวเดียวถูกใช้ทุกร้าน (เมนูกลางของเชน §6)
        countSellableItems({ id: branch.id, tenantId: actor.tenantId, currency: branch.currency }),
        prisma.staff.count({ where: { branchId: branch.id, isActive: true } }),
      ]);

      return {
        ...branch,
        day: today.ymd,
        salesTotal: sales._sum.grandTotal ?? 0,
        billCount: sales._count._all,
        openBills,
        hasOpenShift: openShifts > 0,
        tableCount,
        menuItemCount,
        staffCount,
        isCurrent: branch.id === actor.branchId,
      };
    }),
  );

  // ฿ กับ ₫ บวกกันไม่ได้ — ยอดรวมหนึ่งก้อนต่อสกุลเงินเสมอ
  const totals = new Map<Currency, { salesTotal: number; billCount: number }>();

  for (const row of rows) {
    const current = totals.get(row.currency) ?? { salesTotal: 0, billCount: 0 };
    totals.set(row.currency, {
      salesTotal: current.salesTotal + row.salesTotal,
      billCount: current.billCount + row.billCount,
    });
  }

  return {
    ok: true as const,
    data: {
      tenant,
      branches: rows,
      totalsByCurrency: [...totals.entries()].map(([currency, value]) => ({ currency, ...value })),
    },
  };
}

export type ChainBranchRow = Extract<
  Awaited<ReturnType<typeof getChainOverview>>,
  { ok: true }
>["data"]["branches"][number];

/**
 * เพิ่มสาขาใหม่ในเชน — อัตราภาษี/ค่าบริการคัดลอกจากสาขาที่กำลังทำงาน แก้ทีหลังที่หน้าตั้งค่า
 *
 * **ทรานแซกชันเดียว:** สาขา + แถว `DocumentCounter` ของทุกชุด + AuditLog
 * ขาดแถว counter = การรับเงินครั้งแรกของสาขาล้มทั้งที่ลูกค้าจ่ายแล้ว (spec §4 ข้อ 4)
 * · สาขาใหม่ไม่มีสถานีครัว/โต๊ะ/พนักงาน/เมนู — หน้าภาพรวมเชนแสดงจำนวนตามจริง
 */
export async function createBranch(
  actor: CurrentStaff,
  input: { name: string; code: string; currency: string; timezone: string },
) {
  if (!canManageChain(actor.role)) {
    return fail("error.cannot_manage_chain");
  }

  const name = input.name.trim();
  const code = input.code.trim().toUpperCase();
  const timezone = input.timezone.trim();
  const currency = input.currency.trim();

  if (!name || name.length > 120) {
    return fail("error.branch_name_required");
  }

  if (!BRANCH_CODE_PATTERN.test(code)) {
    return fail("error.branch_code_invalid");
  }

  if (!isCurrency(currency)) {
    return fail("error.currency_unknown", { currency });
  }

  if (!timezone || invalidTimezone(timezone)) {
    return fail("error.timezone_unknown", { timezone });
  }

  const duplicate = await prisma.branch.findFirst({
    where: { tenantId: actor.tenantId, code },
    select: { id: true },
  });

  if (duplicate) {
    return fail("error.branch_code_duplicate", { code });
  }

  const source = actor.branch;
  const ipAddress = await clientIp();

  try {
    const branch = await prisma.$transaction(async (tx) => {
      const created = await tx.branch.create({
        data: {
          tenantId: actor.tenantId,
          code,
          name,
          currency,
          timezone,
          vatRateBp: source.vatRateBp,
          serviceChargeBp: source.serviceChargeBp,
          pricesIncludeVat: source.pricesIncludeVat,
          staffMealDiscountBp: source.staffMealDiscountBp,
        },
        select: { id: true },
      });

      await tx.documentCounter.createMany({
        data: DOCUMENT_SERIES.map((series) => ({ branchId: created.id, series })),
      });

      await tx.auditLog.create({
        data: {
          branchId: created.id,
          staffId: actor.id,
          action: "branch.create",
          entityType: "branch",
          entityId: created.id,
          ipAddress,
          metadata: { code, name, currency, timezone, ratesCopiedFrom: source.code },
        },
      });

      return created;
    });

    return { ok: true as const, branchId: branch.id };
  } catch (error) {
    // สองเครื่องกดสร้างรหัสเดียวกันพร้อมกัน — ตัวตรวจข้างบนผ่านทั้งคู่ ฐานกันให้ที่ unique
    if ((error as { code?: string }).code === "P2002") {
      return fail("error.branch_code_duplicate", { code });
    }

    throw error;
  }
}

/**
 * สลับสาขาที่เจ้าของเชนกำลังจัดการบนจอหลังร้าน — ออกใบใหม่ของสาขาปลายทาง แล้วปิดใบเดิม
 *
 * **ไม่แก้ `branchId` ของใบเดิม** เพราะ token ผูก `bid` ไว้ และประวัติล็อกอินต้องบอกได้ว่า
 * ช่วงไหนทำงานในนามสาขาไหน · สร้างก่อนปิดในทรานแซกชันเดียว — ล้มกลางทาง = ยังล็อกอินอยู่
 * ที่สาขาเดิม ไม่ใช่ถูกเตะออกเงียบ ๆ · POS/KDS ไม่มีการสลับ (เป็นเครื่องในร้านจริง)
 */
export async function switchActingBranch(
  actor: CurrentStaff,
  currentSessionId: string,
  targetBranchId: string,
  ipAddress: string | null,
) {
  if (!canManageChain(actor.role)) {
    return fail("error.cannot_manage_chain");
  }

  const target = await prisma.branch.findFirst({
    where: { id: targetBranchId, tenantId: actor.tenantId, isActive: true },
    select: { id: true, code: true, name: true },
  });

  if (!target) {
    return fail("error.branch_not_found");
  }

  if (target.id === actor.branchId) {
    return fail("error.branch_already_current");
  }

  const session = await prisma.$transaction(async (tx) => {
    const created = await createStaffSession(
      { staffId: actor.id, branchId: target.id, screen: "admin", ipAddress },
      tx,
    );

    await tx.staffSession.updateMany({
      where: { id: currentSessionId, staffId: actor.id, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: SESSION_REVOKE_REASONS.switchBranch },
    });

    await tx.auditLog.create({
      data: {
        branchId: target.id,
        staffId: actor.id,
        action: "staff.switch_branch",
        entityType: "branch",
        entityId: target.id,
        ipAddress,
        metadata: { fromBranchId: actor.branchId, fromBranchCode: actor.branch.code, toBranchCode: target.code },
      },
    });

    return created;
  });

  return { ok: true as const, session, branch: target };
}

/** จำนวนเมนูที่ร้านนี้ขายได้จริงตอนนี้ — ตัดสินด้วย menu-resolve.ts ตัวเดียวกับหน้าลูกค้า */
async function countSellableItems(branch: MenuBranch): Promise<number> {
  const categories = await resolveBranchMenu(branch);

  return categories.reduce(
    (sum, category) => sum + category.items.filter((item) => item.sellable).length,
    0,
  );
}
