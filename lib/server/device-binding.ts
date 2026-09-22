import "server-only";

import type { StaffRole } from "@/lib/generated/prisma/enums";
import { countKey, type MessageParams } from "@/lib/i18n/translate";
import type { MessageKey } from "@/lib/i18n/vi";
import { canBindDevice } from "@/lib/rbac";
import { clientIp } from "@/lib/server/client-ip";
import { prisma } from "@/lib/server/db";
import { verifyPin } from "@/lib/server/pin";
import { readSignedPayload, signPayload } from "@/lib/server/signed-token";
import {
  MAX_FAILED_ATTEMPTS,
  checkLoginThrottle,
  clearLoginThrottle,
  recordFailedLogin,
} from "@/lib/server/staff-login-throttle";

/**
 * ผูกเครื่องกับสาขา (ก้อนเชน · spec §5.2) — ส่วนที่ **ไม่แตะ cookie**
 *
 * ตัวที่อ่าน/เขียน cookie จริงอยู่ที่ lib/server/staff-session.ts (`readDeviceOnRequest`
 * / `setUpDevice`) แยกไว้ด้วยเหตุผลเดียวกับ staff-session-store.ts: `cookies()` เรียกนอก
 * request ของ Next ไม่ได้ ตรรกะที่อยู่ปนกับมันจึงทดสอบไม่ได้เลย
 *
 * ── ทำไมต้องมี ──────────────────────────────────────────────────────────
 * รหัสพนักงานไม่ซ้ำ **ทั้งเชน** แต่พนักงานส่วนใหญ่ทำงานได้สาขาเดียว หน้าล็อกอินจึงต้องรู้
 * ว่าตัวเองอยู่ร้านไหนก่อนมีใครล็อกอิน — และคำตอบนั้นต้อง **ไม่ใช่ลิสต์ร้านให้เลือก**
 * (แจกชื่อทุกร้านในระบบให้คนนอก) และ **ไม่ใช่ช่องให้พิมพ์ทุกครั้ง** (หน้าร้านสลับคนทุกไม่กี่นาที)
 */

export type DeviceBinding = {
  branchId: string;
  tenantId: string;
  branchCode: string;
  branchName: string;
};

type DeviceTokenPayload = { typ: "device"; bid: string; tid: string; iat: number };

export function createDeviceToken(branch: { id: string; tenantId: string }): string {
  const payload: DeviceTokenPayload = {
    typ: "device",
    bid: branch.id,
    tid: branch.tenantId,
    iat: Date.now(),
  };

  return signPayload(payload);
}

/**
 * เครื่องนี้เป็นของสาขาไหน — `null` = ถือว่ายังไม่ได้ตั้ง
 *
 * ครบสามชั้น: ลายเซ็นผ่าน · payload เป็นของเครื่องจริง (`typ`) · สาขายังเปิดอยู่และอยู่เชนที่
 * token บอก — สาขาที่ถูกปิดทีหลังทำให้ทุกเครื่องของสาขานั้นกลับไปหน้าตั้งเครื่องเอง
 */
export async function resolveDeviceToken(
  token: string | null | undefined,
): Promise<DeviceBinding | null> {
  if (!token) {
    return null;
  }

  const payload = readSignedPayload(token) as Partial<DeviceTokenPayload> | null;

  if (
    !payload ||
    payload.typ !== "device" ||
    typeof payload.bid !== "string" ||
    typeof payload.tid !== "string"
  ) {
    return null;
  }

  const branch = await prisma.branch.findFirst({
    where: { id: payload.bid, tenantId: payload.tid, isActive: true },
    select: { id: true, tenantId: true, code: true, name: true },
  });

  return branch
    ? {
        branchId: branch.id,
        tenantId: branch.tenantId,
        branchCode: branch.code,
        branchName: branch.name,
      }
    : null;
}

export type DeviceSetupInput = {
  tenantSlug: string;
  branchCode: string;
  staffCode: string;
  pin: string;
};

export type DeviceSetupResult =
  | {
      ok: true;
      branch: { id: string; tenantId: string; code: string; name: string };
      staff: { id: string; name: string; role: StaffRole };
    }
  | { ok: false; errorKey: MessageKey; params?: MessageParams };

/**
 * ตรวจการตั้งเครื่อง — ผ่านเมื่อคนกรอกเป็นเจ้าของเชน หรือผู้จัดการของสาขานั้น
 *
 * ผิดข้อไหนก็ตามได้ **ข้อความเดียว** (`error.device_setup_invalid`) — ไม่บอกว่ารหัสเชน/
 * รหัสสาขามีจริงไหม และไม่บอกว่า PIN ถูกแต่ตำแหน่งไม่พอ (ท่าเดียวกับหน้าล็อกอิน)
 * · ตรวจตัวนับ PIN ผิด **ก่อน** ตรวจ PIN และนับรวมกับตัวนับของการล็อกอิน
 */
export async function verifyDeviceSetup(input: DeviceSetupInput): Promise<DeviceSetupResult> {
  const slug = input.tenantSlug.trim().toLowerCase();
  const branchCode = input.branchCode.trim().toUpperCase();
  const staffCode = input.staffCode.trim();

  if (!slug || !branchCode || !staffCode || !input.pin) {
    return { ok: false, errorKey: "error.device_setup_fields_required" };
  }

  const invalid: DeviceSetupResult = { ok: false, errorKey: "error.device_setup_invalid" };

  const tenant = await prisma.tenant.findUnique({ where: { slug }, select: { id: true } });

  if (!tenant) {
    return invalid;
  }

  const throttle = await checkLoginThrottle(tenant.id, staffCode);

  if (throttle.locked) {
    return {
      ok: false,
      errorKey: countKey("error.locked_out", throttle.minutesLeft),
      params: { count: throttle.minutesLeft },
    };
  }

  const [branch, staff] = await Promise.all([
    prisma.branch.findFirst({
      where: { tenantId: tenant.id, code: branchCode, isActive: true },
      select: { id: true, tenantId: true, code: true, name: true },
    }),
    prisma.staff.findFirst({
      where: { tenantId: tenant.id, code: staffCode, isActive: true },
      select: { id: true, name: true, role: true, branchId: true, pinHash: true },
    }),
  ]);

  // รหัสที่ไม่มีอยู่จริงไม่มีแถวให้นับ — กันการไล่สุ่มรหัสต้องเป็น rate limit ระดับ IP (งานก่อน deploy)
  if (!staff) {
    return invalid;
  }

  const ipAddress = await clientIp();

  if (!verifyPin(input.pin, staff.pinHash)) {
    const attempt = await recordFailedLogin(tenant.id, staffCode);

    await prisma.auditLog.create({
      data: {
        branchId: staff.branchId,
        staffId: staff.id,
        action: "staff.login_failed",
        entityType: "staff",
        entityId: staff.id,
        ipAddress,
        metadata: {
          staffCode,
          screen: "device_setup",
          attempt,
          locked: attempt >= MAX_FAILED_ATTEMPTS,
        },
      },
    });

    return invalid;
  }

  // PIN ถูกแต่ไม่มีสิทธิ์ตั้งเครื่องให้สาขานี้ — ไม่นับเป็นการเดา PIN แต่ตอบข้อความเดียวกัน
  if (!branch || !canBindDevice(staff.role, staff.branchId, branch.id)) {
    return invalid;
  }

  await clearLoginThrottle(tenant.id, staffCode);

  await prisma.auditLog.create({
    data: {
      branchId: branch.id,
      staffId: staff.id,
      action: "device.bind",
      entityType: "branch",
      entityId: branch.id,
      ipAddress,
      metadata: { staffCode, role: staff.role, branchCode: branch.code },
    },
  });

  return { ok: true, branch, staff: { id: staff.id, name: staff.name, role: staff.role } };
}
