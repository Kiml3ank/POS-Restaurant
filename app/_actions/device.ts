"use server";

import { redirect } from "next/navigation";

import { formError, type FormState } from "@/lib/form-state";
import type { StaffScreen } from "@/lib/rbac";
import { setUpDevice } from "@/lib/server/staff-session";

/**
 * ตั้งเครื่องให้สาขา (ก้อนเชน · spec §5.2) — action เดียวของทั้งสามหน้าล็อกอิน
 *
 * อยู่นอก route group เพราะไม่ใช่ของจอไหนจอหนึ่ง — cookie เครื่องใบเดียวใช้ทั้งสามจอ
 * สำเร็จแล้ว **พากลับหน้าล็อกอินของจอเดิม** ไม่ล็อกอินให้ (คนตั้งเครื่องไม่ใช่คนที่จะใช้เครื่อง)
 *
 * `screen` จากฟอร์มใช้แค่เลือกหน้าที่จะพากลับ ค่าที่ไม่รู้จักตกไปที่ POS — ไม่มีสิทธิ์อะไรผูกกับค่านี้
 */
const LOGIN_PATHS: Record<StaffScreen, string> = {
  pos: "/pos/login",
  kds: "/kds/login",
  admin: "/admin/login",
};

export async function deviceSetupAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const result = await setUpDevice({
    tenantSlug: String(formData.get("tenantSlug") ?? ""),
    branchCode: String(formData.get("branchCode") ?? ""),
    staffCode: String(formData.get("staffCode") ?? ""),
    pin: String(formData.get("pin") ?? ""),
  });

  if (!result.ok) {
    return formError(result);
  }

  const screen = String(formData.get("screen") ?? "");
  redirect(Object.hasOwn(LOGIN_PATHS, screen) ? LOGIN_PATHS[screen as StaffScreen] : LOGIN_PATHS.pos);
}
