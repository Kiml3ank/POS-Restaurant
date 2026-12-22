import "server-only";

import { branchClock } from "@/lib/branch-clock";
import { Prisma } from "@/lib/generated/prisma/client";
import type { PromotionKind } from "@/lib/generated/prisma/enums";
import type { MessageParams } from "@/lib/i18n/translate";
import type { MessageKey } from "@/lib/i18n/vi";
import { applyTranslationPatch, readMenuTranslation } from "@/lib/menu-i18n";
import { promotionStatus } from "@/lib/promotion";
import { canManagePromotions } from "@/lib/rbac";
import { prisma } from "@/lib/server/db";
import { announceMenuChanged } from "@/lib/server/menu-admin";
import type { CurrentStaff } from "@/lib/server/staff-session";

/**
 * หลังร้าน: โปรโมชัน (spec 2026-09-29-plan-promotions-design.md §5)
 *
 * - ตรวจสิทธิ์เองทุกฟังก์ชัน (Server Action ถูกยิงตรงได้ — ซ่อนปุ่ม ≠ กันสิทธิ์)
 * - `tenantId` มาจาก staff เสมอ · id ที่ส่งมา (โปร/เมนู/หมวด/ร้าน) ต้องเป็นของเชนนี้
 * - เขียนหลายตาราง + AuditLog ในทรานแซกชันเดียว · ประกาศ `menu.changed` ทุกร้านหลัง commit
 * - คืน errorKey ไม่คืนประโยค · ไม่คิดราคา (ที่เดียวที่คิดคือ menu-resolve.ts)
 */

export type PromotionInput = {
  name: string;
  nameEn: string;
  nameLo: string;
  kind: PromotionKind;
  value: number;
  startDay: string;
  endDay: string | null;
  weekdays: number;
  startMinute: number | null;
  endMinute: number | null;
  menuItemIds: string[];
  categoryIds: string[];
  /**
   * ขอบเขตร้านแบบชัดเจน (รีวิว 2026-09-29) — true = ทุกร้านในเชน (ไม่สนรายการ) · false = เฉพาะ `branchIds` ซึ่งห้ามว่าง
   * เดิมใช้ "รายการว่าง = ทุกร้าน" อย่างเดียว → ปิด "ทุกร้าน" แล้วไม่ติ๊กร้านไหน = โปรทั้งเชนแบบเงียบ ๆ
   */
  allBranches: boolean;
  branchIds: string[];
};

export type PromotionAdminResult<T = object> =
  | ({ ok: true } & T)
  | { ok: false; errorKey: MessageKey; params?: MessageParams };

type Failure = { ok: false; errorKey: MessageKey };

const DENIED: Failure = { ok: false, errorKey: "error.cannot_manage_promotions" };
const NOT_FOUND: Failure = { ok: false, errorKey: "error.promo_not_found" };
const NAME_MAX = 80;
const MINUTES_PER_DAY = 24 * 60;

/** "YYYY-MM-DD" ที่เป็นวันจริง (2026-02-30 ไม่ผ่าน) */
function validDay(text: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);

  if (!match) {
    return false;
  }

  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.toISOString().slice(0, 10) === text;
}

function validMinute(value: number | null): boolean {
  return value === null || (Number.isInteger(value) && value >= 0 && value < MINUTES_PER_DAY);
}

/** ค่าที่ตรวจได้โดยไม่แตะฐาน — คืน errorKey แรกที่ผิด หรือ null */
function invalidReason(input: PromotionInput): MessageKey | null {
  const name = input.name.trim();

  if (name.length < 1 || name.length > NAME_MAX) {
    return "error.promo_name_required";
  }

  const valueOk =
    Number.isInteger(input.value) &&
    (input.kind === "PERCENT" ? input.value >= 1 && input.value <= 10_000 : input.value > 0);

  if (!valueOk) {
    return "error.promo_value_invalid";
  }

  if (input.menuItemIds.length + input.categoryIds.length === 0) {
    return "error.promo_target_required";
  }

  if (!input.allBranches && input.branchIds.length === 0) {
    return "error.promo_branches_required";
  }

  if (!Number.isInteger(input.weekdays) || input.weekdays <= 0 || input.weekdays > 127) {
    return "error.promo_weekdays_required";
  }

  if (
    !validDay(input.startDay) ||
    (input.endDay !== null && (!validDay(input.endDay) || input.endDay < input.startDay))
  ) {
    return "error.promo_dates_invalid";
  }

  const bothEmpty = input.startMinute === null && input.endMinute === null;
  const bothSet = input.startMinute !== null && input.endMinute !== null;

  if (
    !validMinute(input.startMinute) ||
    !validMinute(input.endMinute) ||
    !(bothEmpty || (bothSet && input.endMinute! > input.startMinute!))
  ) {
    return "error.promo_time_invalid";
  }

  return null;
}

const unique = (ids: string[]) => [...new Set(ids)];

/** ร้านที่จะเก็บจริง — ทุกร้าน = ไม่เก็บรายการ (ไม่มีแถว PromotionBranch = ทุกร้าน) */
const branchIdsOf = (input: PromotionInput) => (input.allBranches ? [] : unique(input.branchIds));

/**
 * id ทุกตัวต้องเป็นของเชนนี้ (เมนู/หมวดของเชนหรือของร้านในเชน · ร้านในเชน)
 * ร้านที่ปิดใช้งานแล้วยังรับได้ — แก้โปรที่เคยผูกร้านนั้นต้องไม่ถูกบังคับให้ทิ้งร้าน (ทิ้งแล้วโปรอาจกลายเป็นทั้งเชน)
 */
async function targetsBelongToChain(tenantId: string, input: PromotionInput): Promise<boolean> {
  const [items, categories, branches] = await Promise.all([
    prisma.menuItem.count({ where: { id: { in: unique(input.menuItemIds) }, tenantId } }),
    prisma.menuCategory.count({ where: { id: { in: unique(input.categoryIds) }, tenantId } }),
    prisma.branch.count({ where: { id: { in: branchIdsOf(input) }, tenantId } }),
  ]);

  return (
    items === unique(input.menuItemIds).length &&
    categories === unique(input.categoryIds).length &&
    branches === branchIdsOf(input).length
  );
}

async function guard(staff: CurrentStaff, input: PromotionInput): Promise<Failure | null> {
  if (!canManagePromotions(staff.role)) {
    return DENIED;
  }

  const reason = invalidReason(input);

  if (reason) {
    return { ok: false, errorKey: reason };
  }

  if (!(await targetsBelongToChain(staff.branch.tenantId, input))) {
    return { ok: false, errorKey: "error.promo_target_not_found" };
  }

  return null;
}

function rowData(input: PromotionInput, current: unknown = null) {
  const translations = applyTranslationPatch(current, { en: { name: input.nameEn }, lo: { name: input.nameLo } });

  return {
    name: input.name.trim(),
    translations: translations === null ? Prisma.DbNull : (translations as Prisma.InputJsonValue),
    kind: input.kind,
    value: input.value,
    startDay: input.startDay,
    endDay: input.endDay,
    weekdays: input.weekdays,
    startMinute: input.startMinute,
    endMinute: input.endMinute,
  };
}

function linkData(input: PromotionInput) {
  return {
    items: { create: unique(input.menuItemIds).map((menuItemId) => ({ menuItemId })) },
    categories: { create: unique(input.categoryIds).map((categoryId) => ({ categoryId })) },
    branches: { create: branchIdsOf(input).map((branchId) => ({ branchId })) },
  };
}

/** ค่าที่ลง AuditLog — ไม่ใช่ทั้งแถว (metadata ต้องเป็น Json ธรรมดา) */
function auditSnapshot(input: Omit<PromotionInput, "nameEn" | "nameLo" | "allBranches"> & { allBranches?: boolean }) {
  return {
    name: input.name.trim(),
    kind: input.kind,
    value: input.value,
    startDay: input.startDay,
    endDay: input.endDay,
    weekdays: input.weekdays,
    startMinute: input.startMinute,
    endMinute: input.endMinute,
    menuItemIds: input.menuItemIds,
    categoryIds: input.categoryIds,
    branchIds: input.allBranches === false || input.allBranches === undefined ? input.branchIds : [],
  };
}

async function writeAudit(
  tx: Prisma.TransactionClient,
  staff: CurrentStaff,
  action: string,
  entityId: string,
  metadata: Prisma.InputJsonObject,
): Promise<void> {
  await tx.auditLog.create({
    data: { branchId: staff.branchId, staffId: staff.id, action, entityType: "promotion", entityId, metadata },
  });
}

export async function createPromotion(
  staff: CurrentStaff,
  input: PromotionInput,
): Promise<PromotionAdminResult<{ id: string }>> {
  const failure = await guard(staff, input);

  if (failure) {
    return failure;
  }

  const id = await prisma.$transaction(async (tx) => {
    const created = await tx.promotion.create({
      data: { tenantId: staff.branch.tenantId, ...rowData(input), ...linkData(input) },
    });

    await writeAudit(tx, staff, "promotion.create", created.id, auditSnapshot(input));

    return created.id;
  });

  await announceMenuChanged(staff, "chain");

  return { ok: true, id };
}

export async function updatePromotion(
  staff: CurrentStaff,
  id: string,
  input: PromotionInput,
): Promise<PromotionAdminResult<{ id: string }>> {
  const failure = await guard(staff, input);

  if (failure) {
    return failure;
  }

  const existing = await getPromotionForEdit(staff, id);

  if (!existing) {
    return NOT_FOUND;
  }

  await prisma.$transaction(async (tx) => {
    // ตารางเชื่อมเขียนใหม่ทั้งชุด — ง่ายกว่าและถูกกว่าการไล่ diff
    await tx.promotionItem.deleteMany({ where: { promotionId: id } });
    await tx.promotionCategory.deleteMany({ where: { promotionId: id } });
    await tx.promotionBranch.deleteMany({ where: { promotionId: id } });
    await tx.promotion.update({ where: { id }, data: { ...rowData(input, existing.translations), ...linkData(input) } });
    await writeAudit(tx, staff, "promotion.update", id, {
      before: auditSnapshot(existing),
      after: auditSnapshot(input),
    });
  });

  await announceMenuChanged(staff, "chain");

  return { ok: true, id };
}

export async function setPromotionActive(
  staff: CurrentStaff,
  id: string,
  isActive: boolean,
): Promise<PromotionAdminResult> {
  if (!canManagePromotions(staff.role)) {
    return DENIED;
  }

  const found = await prisma.promotion.findFirst({ where: { id, tenantId: staff.branch.tenantId } });

  if (!found) {
    return NOT_FOUND;
  }

  await prisma.$transaction(async (tx) => {
    await tx.promotion.update({ where: { id }, data: { isActive } });
    await writeAudit(tx, staff, "promotion.toggle", id, { name: found.name, before: found.isActive, after: isActive });
  });

  await announceMenuChanged(staff, "chain");

  return { ok: true };
}

/** เคยถูกใช้ในบิล = ปิดแทนการลบ (ประวัติอ่านง่าย) · ไม่เคย = ลบจริง */
export async function deletePromotion(
  staff: CurrentStaff,
  id: string,
): Promise<PromotionAdminResult<{ deactivated: boolean }>> {
  if (!canManagePromotions(staff.role)) {
    return DENIED;
  }

  const found = await prisma.promotion.findFirst({ where: { id, tenantId: staff.branch.tenantId } });

  if (!found) {
    return NOT_FOUND;
  }

  const used = (await prisma.orderItem.count({ where: { promotionId: id } })) > 0;

  await prisma.$transaction(async (tx) => {
    if (used) {
      await tx.promotion.update({ where: { id }, data: { isActive: false } });
    } else {
      await tx.promotion.delete({ where: { id } });
    }

    await writeAudit(tx, staff, "promotion.delete", id, { name: found.name, deactivated: used });
  });

  await announceMenuChanged(staff, "chain");

  return { ok: true, deactivated: used };
}

export async function getPromotionForEdit(staff: CurrentStaff, id: string) {
  const row = await prisma.promotion.findFirst({
    where: { id, tenantId: staff.branch.tenantId },
    include: { items: true, categories: true, branches: true },
  });

  if (!row) {
    return null;
  }

  return {
    id: row.id,
    name: row.name,
    nameEn: readMenuTranslation(row.translations, "en", "name") ?? "",
    nameLo: readMenuTranslation(row.translations, "lo", "name") ?? "",
    translations: row.translations,
    kind: row.kind,
    value: row.value,
    startDay: row.startDay,
    endDay: row.endDay,
    weekdays: row.weekdays,
    startMinute: row.startMinute,
    endMinute: row.endMinute,
    isActive: row.isActive,
    menuItemIds: row.items.map((item) => item.menuItemId),
    categoryIds: row.categories.map((category) => category.categoryId),
    allBranches: row.branches.length === 0,
    branchIds: row.branches.map((branch) => branch.branchId),
  };
}

export type PromotionForEdit = NonNullable<Awaited<ReturnType<typeof getPromotionForEdit>>>;

/** รายการในหลังร้าน — ป้ายสถานะคิดตามเวลาของร้านที่ session ทำงานอยู่ */
export async function listPromotions(staff: CurrentStaff) {
  const clock = branchClock(staff.branch.timezone);
  const rows = await prisma.promotion.findMany({
    where: { tenantId: staff.branch.tenantId },
    orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
    include: {
      items: { include: { menuItem: { select: { name: true } } } },
      categories: { include: { category: { select: { name: true } } } },
      branches: { include: { branch: { select: { name: true } } } },
    },
  });

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    kind: row.kind,
    value: row.value,
    startDay: row.startDay,
    endDay: row.endDay,
    weekdays: row.weekdays,
    startMinute: row.startMinute,
    endMinute: row.endMinute,
    isActive: row.isActive,
    status: promotionStatus(row, clock),
    targetNames: [
      ...row.categories.map((category) => category.category.name),
      ...row.items.map((item) => item.menuItem.name),
    ],
    branchNames: row.branches.map((branch) => branch.branch.name),
  }));
}

export type PromotionListRow = Awaited<ReturnType<typeof listPromotions>>[number];

/** ตัวเลือกของฟอร์ม — เป้าเลือกได้เฉพาะเมนู/หมวดของเชน (โปรเป็นของเชน) · ร้านที่เปิดอยู่ */
export async function getPromotionFormOptions(staff: CurrentStaff) {
  const tenantId = staff.branch.tenantId;
  const [tenant, categories, branches] = await Promise.all([
    prisma.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { menuCurrency: true } }),
    prisma.menuCategory.findMany({
      where: { tenantId, branchId: null },
      orderBy: { sortOrder: "asc" },
      include: {
        items: { where: { branchId: null }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true } },
      },
    }),
    prisma.branch.findMany({
      where: { tenantId, isActive: true },
      orderBy: { code: "asc" },
      select: { id: true, name: true },
    }),
  ]);

  return {
    currency: tenant.menuCurrency,
    categories: categories.map((category) => ({ id: category.id, name: category.name, items: category.items })),
    branches,
  };
}
