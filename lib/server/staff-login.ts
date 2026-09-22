import "server-only";

import { countKey } from "@/lib/i18n/translate";
import { canActInBranch, type StaffScreen } from "@/lib/rbac";
import { clientIp } from "@/lib/server/client-ip";
import { prisma } from "@/lib/server/db";
import type { DeviceBinding } from "@/lib/server/device-binding";
import { verifyPin } from "@/lib/server/pin";
import {
  MAX_FAILED_ATTEMPTS,
  checkLoginThrottle,
  clearLoginThrottle,
  recordFailedLogin,
} from "@/lib/server/staff-login-throttle";
import { createStaffSession, purgeExpiredStaffSessions } from "@/lib/server/staff-session-store";

/**
 * ตรรกะล็อกอินทั้งหมดที่ **ไม่แตะ cookie** (ก้อนเชน — แยกออกจาก staff-session.ts)
 *
 * ค้นพนักงานเฉพาะในเชนของเครื่อง แล้วผ่านเมื่อเป็นคนของสาขาเครื่องหรือเป็นเจ้าของเชน
 * (`canActInBranch`) — คนของสาขาอื่นได้ข้อความเดียวกับ PIN ผิดและนับเป็นครั้งที่ผิด
 * เพื่อไม่ให้หน้าล็อกอินกลายเป็นที่ไล่ถามว่ารหัสไหนมีอยู่ที่สาขาอื่น
 *
 * session ที่ออกให้เป็นของ **สาขาเครื่อง** ไม่ใช่สาขาบ้าน — เจ้าของที่ยืนอยู่ที่ Q7
 * กดอะไรก็ต้องลงบัญชีของ Q7
 */
export async function authenticateStaff(
  device: DeviceBinding,
  staffCode: string,
  pin: string,
  screen: StaffScreen,
) {
  const code = staffCode.trim();

  if (!code || !pin) {
    return { ok: false as const, errorKey: "error.pin_fields_required" as const };
  }

  // ข้อความเดียวกันทั้งรหัสไม่มีจริง · PIN ผิด · ผิดสาขา
  const invalid = { ok: false as const, errorKey: "error.bad_pin" as const };

  const staff = await prisma.staff.findFirst({
    where: { tenantId: device.tenantId, code, isActive: true },
    include: { branch: true },
  });

  if (!staff) {
    return invalid;
  }

  const throttle = await checkLoginThrottle(device.tenantId, code);

  if (throttle.locked) {
    return {
      ok: false as const,
      errorKey: countKey("error.locked_out", throttle.minutesLeft),
      params: { count: throttle.minutesLeft },
    };
  }

  const ipAddress = await clientIp();

  // ตรวจ PIN ทุกครั้งแม้จะรู้แล้วว่าผิดสาขา — ไม่งั้นเวลาที่ใช้ตอบจะบอกได้ว่ารหัสนี้อยู่สาขาอื่น
  const pinOk = verifyPin(pin, staff.pinHash);
  const allowedHere = canActInBranch(staff.role, staff.branchId, device.branchId);

  if (!pinOk || !allowedHere) {
    const attempt = await recordFailedLogin(device.tenantId, code);

    // ตารางนี้เขียนอย่างเดียว ห้าม update/delete — เป็นหลักฐานเวลามีคนไล่สุ่ม PIN
    // `reason` ใส่เฉพาะเมื่อ PIN ถูกแต่ผิดสาขา — PIN ผิดด้วยคือการกรอกผิดธรรมดา
    await prisma.auditLog.create({
      data: {
        branchId: device.branchId,
        staffId: staff.id,
        action: "staff.login_failed",
        entityType: "staff",
        entityId: staff.id,
        ipAddress,
        metadata: {
          staffCode: code,
          screen,
          attempt,
          locked: attempt >= MAX_FAILED_ATTEMPTS,
          ...(pinOk ? { reason: "other_branch" } : {}),
        },
      },
    });

    return invalid;
  }

  await clearLoginThrottle(device.tenantId, code);

  const session = await createStaffSession({
    staffId: staff.id,
    branchId: device.branchId,
    screen,
    ipAddress,
  });

  await prisma.staff.update({ where: { id: staff.id }, data: { lastLoginAt: new Date() } });

  /**
   * บันทึกการเข้าที่ **สำเร็จ** ด้วย ไม่ใช่เฉพาะที่ผิด (spec §26 Login history) —
   * คำถามสำคัญที่สุดตอนสืบสวนคือ "ตอนที่บิลนั้นถูกยกเลิก ใครล็อกอินอยู่บ้าง"
   */
  await prisma.auditLog.create({
    data: {
      branchId: device.branchId,
      staffId: staff.id,
      action: "staff.login",
      entityType: "staff_session",
      entityId: session.id,
      ipAddress,
      metadata: { staffCode: code, screen, role: staff.role },
    },
  });

  // เก็บกวาดของเก่าแบบเงียบ ๆ — ล้มเหลวก็ไม่ควรทำให้การล็อกอินล้มตาม
  void purgeExpiredStaffSessions().catch(() => {});

  return { ok: true as const, staff, session };
}
