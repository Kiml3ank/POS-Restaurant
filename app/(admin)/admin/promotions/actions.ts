"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import { minuteFromTime, WEEKDAY_ORDER, weekdayBit } from "@/lib/branch-clock";
import { formError, type FormState } from "@/lib/form-state";
import { parseMoneyInput } from "@/lib/money";
import { percentToBp } from "@/lib/percent";
import { canAccessScreen } from "@/lib/rbac";
import { prisma } from "@/lib/server/db";
import {
  createPromotion,
  deletePromotion,
  setPromotionActive,
  updatePromotion,
  type PromotionInput,
} from "@/lib/server/promotion-admin";
import { getCurrentStaff } from "@/lib/server/staff-session";

/**
 * Server Action ของหน้าโปรโมชัน — ไฟล์ "use server" export ได้เฉพาะ async function (กฎ CLAUDE.md §2)
 *
 * แค่แปลงฟอร์มเป็น `PromotionInput` · สิทธิ์ ค่า และความเป็นของเชน ตรวจซ้ำที่ `lib/server/promotion-admin.ts` ทุกครั้ง
 * (ยิง POST ตรงได้) · ค่าที่อ่านไม่ออกส่งต่อเป็น NaN ให้ชั้นนั้นปฏิเสธที่เดียว ไม่เงียบ ๆ กลายเป็น 0
 */

const NOT_SIGNED_IN: FormState = { status: "error", messageKey: "error.session_expired" };

async function requireAdminStaff() {
  const staff = await getCurrentStaff("admin");
  return staff && canAccessScreen(staff.role, "admin") ? staff : null;
}

async function inputFromForm(formData: FormData, tenantId: string): Promise<PromotionInput> {
  const kind = formData.get("kind") === "AMOUNT" ? "AMOUNT" : "PERCENT";
  const valueText = String(formData.get("value") ?? "");
  let value: number;

  if (kind === "PERCENT") {
    value = percentToBp(valueText);
  } else {
    // โปรจำนวนเงินอยู่ในสกุลของเมนูเชน ไม่ใช่สกุลของร้านที่เจ้าของบังเอิญยืนอยู่
    const tenant = await prisma.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { menuCurrency: true } });
    value = parseMoneyInput(valueText, tenant.menuCurrency) ?? Number.NaN;
  }

  const weekdays = WEEKDAY_ORDER.filter((code) => formData.get(`day_${code}`) === "on").reduce(
    (sum, code) => sum + weekdayBit(code),
    0,
  );
  const allBranches = formData.get("allBranches") === "on";

  return {
    name: String(formData.get("name") ?? ""),
    nameVi: String(formData.get("nameVi") ?? ""),
    nameLo: String(formData.get("nameLo") ?? ""),
    kind,
    value,
    startDay: String(formData.get("startDay") ?? "").trim(),
    endDay: String(formData.get("endDay") ?? "").trim() || null,
    weekdays,
    startMinute: minuteFromTime(String(formData.get("startTime") ?? "")),
    endMinute: minuteFromTime(String(formData.get("endTime") ?? "")),
    menuItemIds: formData.getAll("menuItemIds").map(String),
    categoryIds: formData.getAll("categoryIds").map(String),
    allBranches,
    branchIds: allBranches ? [] : formData.getAll("branchIds").map(String),
  };
}

export async function savePromotionAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const staff = await requireAdminStaff();

  if (!staff) {
    return NOT_SIGNED_IN;
  }

  const id = String(formData.get("id") ?? "");
  const input = await inputFromForm(formData, staff.branch.tenantId);
  const result = id ? await updatePromotion(staff, id, input) : await createPromotion(staff, input);

  if (!result.ok) {
    return formError(result);
  }

  redirect("/admin/promotions");
}

export async function togglePromotionAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const staff = await requireAdminStaff();

  if (!staff) {
    return NOT_SIGNED_IN;
  }

  const result = await setPromotionActive(staff, String(formData.get("id") ?? ""), formData.get("isActive") === "true");

  if (!result.ok) {
    return formError(result);
  }

  refresh();

  return { status: "success", messageKey: "msg.saved" };
}

export async function deletePromotionAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const staff = await requireAdminStaff();

  if (!staff) {
    return NOT_SIGNED_IN;
  }

  const result = await deletePromotion(staff, String(formData.get("id") ?? ""));

  if (!result.ok) {
    return formError(result);
  }

  if (result.deactivated) {
    return { status: "success", messageKey: "admin.promo.deactivatedInstead" };
  }

  redirect("/admin/promotions");
}
