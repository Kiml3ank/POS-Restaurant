"use server";

import { redirect } from "next/navigation";

import { formError, type FormState } from "@/lib/form-state";
import { isStaffScreen, posHomePath, type StaffScreen } from "@/lib/rbac";
import { setUpDevice } from "@/lib/server/staff-session";

/**
 * ตั้งเครื่อง (ก้อนเชน · เปลี่ยนกติกา 2026-11-07) — action เดียวของทั้งสามหน้าล็อกอิน
 *
 * อยู่นอก route group เพราะไม่ใช่ของจอไหนจอหนึ่ง — cookie เครื่องใบเดียวใช้ทั้งสามจอ
 * สำเร็จ = **ล็อกอินจอเดิมให้เลย** แล้วพาเข้าหน้าแรกของจอ · ตำแหน่งที่เข้าจอนั้นไม่ได้ = พากลับ
 * หน้าล็อกอินของจอเดิม (เครื่องผูกแล้ว) · ค่า `screen` ที่ไม่รู้จักตกไปที่ POS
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
  const raw = String(formData.get("screen") ?? "");
  const screen: StaffScreen = isStaffScreen(raw) ? raw : "pos";

  const result = await setUpDevice(
    {
      tenantSlug: String(formData.get("tenantSlug") ?? ""),
      staffCode: String(formData.get("staffCode") ?? ""),
      pin: String(formData.get("pin") ?? ""),
    },
    screen,
  );

  if (!result.ok) {
    return formError(result);
  }

  if (!result.loggedIn) {
    redirect(LOGIN_PATHS[screen]);
  }

  // หน้าแรกของแต่ละจอ — ตรงกับที่ action ล็อกอินของจอนั้นพาไป
  const home: Record<StaffScreen, string> = {
    pos: posHomePath(result.staff.role),
    kds: "/kds",
    admin: "/admin/menu",
  };
  redirect(home[screen]);
}
