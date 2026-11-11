import "server-only";

import { cookies } from "next/headers";

import { DEVICE_COOKIE, DEVICE_COOKIE_MAX_AGE_DAYS } from "@/lib/device-cookie";
import {
  LAST_STAFF_TTL_DAYS,
  decodeLastStaff,
  encodeLastStaff,
  lastStaffCookieName,
  type LastStaffOnDevice,
} from "@/lib/last-staff-cookie";
import type { StaffRole } from "@/lib/generated/prisma/enums";
import { canAccessScreen, type StaffScreen } from "@/lib/rbac";
import { STAFF_SESSION_COOKIES } from "@/lib/staff-session-cookie";
import { switchActingBranch } from "@/lib/server/chain";
import { clientIp } from "@/lib/server/client-ip";
import {
  createDeviceToken,
  resolveDeviceToken,
  verifyDeviceSetup,
  type DeviceBinding,
  type DeviceSetupInput,
} from "@/lib/server/device-binding";
import { readSignedPayload, signPayload } from "@/lib/server/signed-token";
import { authenticateStaff } from "@/lib/server/staff-login";
import {
  SESSION_REVOKE_REASONS,
  SESSION_TTL_HOURS,
  loadActiveStaffSession,
  toActingStaff,
  revokeStaffSession,
} from "@/lib/server/staff-session-store";

/**
 * Session ของพนักงานหน้าร้าน (บทที่ 9 · แก้ใหญ่ในบทที่ 13b)
 *
 * ── สิ่งที่เปลี่ยนในบทที่ 13b ─────────────────────────────────────────────
 * เดิม cookie ที่เซ็น HMAC **เป็นคำตอบสุดท้าย** ว่าใครล็อกอินอยู่ ซึ่งแปลว่า
 * ยกเลิก session ทันทีไม่ได้ ต้องรอหมดอายุ 8 ชั่วโมง
 *
 * ตอนนี้ cookie เก็บ `jti` = id ของแถวใน `StaffSession` ลายเซ็นยังทำหน้าที่เดิม
 * (กันคนปลอม/เดา id ของคนอื่น) แต่ **คำตอบว่า "ยังใช้ได้ไหม" มาจาก DB ทุก request**
 * → ปุ่ม "เตะออกทุกเครื่อง" · รีเซ็ต PIN แล้วใบเก่าตายทันที · ปิดบัญชีแล้วออกทันที
 *
 * ราคาที่จ่าย: query เพิ่มหนึ่งครั้งต่อ request — แต่เดิมก็ query `Staff` ทุก request
 * อยู่แล้ว (เพื่อดูว่าบัญชียัง active ไหม) ตอนนี้รวมเป็น query เดียวที่ join มาให้เลย
 *
 * **cookie เก่าที่ออกก่อนบทที่ 13b ใช้ไม่ได้อีกต่อไป** (ไม่มี `jti`) ทุกคนต้องใส่ PIN
 * ใหม่หนึ่งครั้ง — ตั้งใจให้เป็นแบบนั้น ไม่ทำ fallback เพราะ fallback แปลว่ายังมี
 * ทางเข้าที่ยกเลิกไม่ได้ค้างอยู่ ซึ่งเป็นสิ่งเดียวที่ทั้งบทนี้พยายามปิด
 *
 * **ทุกฟังก์ชันในไฟล์นี้ผูกกับ "หน้าจอ" เสมอ** เพราะ /pos /kds /admin ถือ cookie
 * คนละใบ (เหตุผลเต็มใน lib/staff-session-cookie.ts)
 *
 * รูปแบบค่าใน cookie: base64url(payload).base64url(hmac)
 */
export { STAFF_SESSION_COOKIES, SESSION_TTL_HOURS };

type StaffTokenPayload = {
  /** id ของแถวใน StaffSession — ตัวที่ทำให้ยกเลิกได้ทันที (บทที่ 13b) */
  jti: string;
  /** staffId */
  sid: string;
  /** branchId — ติดมาด้วยเพื่อตรวจว่า cookie กับแถวใน DB พูดตรงกัน */
  bid: string;
  /** วันหมดอายุ (epoch milliseconds) — ชั้นแรกที่ตัดทิ้งได้โดยไม่ต้องแตะ DB */
  exp: number;
};

/**
 * ประกอบ token — export เพราะ `scripts/dev-staff-cookie.ts` ต้องออก cookie
 * ให้ curl ใช้ทดสอบ และรูปแบบ token ต้องมีที่เดียวเสมอ ไม่ใช่เขียนซ้ำสองที่
 * แล้ววันหนึ่งแก้ที่นี่ที่เดียวจนเครื่องมือ dev พังเงียบ ๆ
 */
export function createStaffToken(payload: StaffTokenPayload): string {
  return signPayload(payload);
}

function readToken(token: string): StaffTokenPayload | null {
  const payload = readSignedPayload(token) as Partial<StaffTokenPayload> | null;

  // ไม่มี jti = cookie รุ่นก่อนบทที่ 13b หรือ token ของเครื่องที่ถูกยัดมาผิดช่อง — ใช้ไม่ได้
  if (
    !payload ||
    typeof payload.jti !== "string" ||
    typeof payload.sid !== "string" ||
    typeof payload.bid !== "string" ||
    typeof payload.exp !== "number" ||
    payload.exp <= Date.now()
  ) {
    return null;
  }

  return payload as StaffTokenPayload;
}

/**
 * ล็อกอินบน "เครื่องที่ตั้งแล้ว" แล้วออก session ให้หน้าจอนั้นหน้าจอเดียว
 *
 * ตรรกะทั้งหมดอยู่ที่ `authenticateStaff()` (lib/server/staff-login.ts) — ที่นี่ทำแค่
 * อ่าน cookie ของเครื่อง แล้วเขียน cookie ของ session กับ "คนล่าสุดที่ใช้เครื่องนี้"
 *
 * ล็อกอินเข้าจอครัวไม่แตะ session ของเครื่อง POS ที่เปิดค้างอยู่ในเบราว์เซอร์เดียวกัน
 */
export async function loginStaff(staffCode: string, pin: string, screen: StaffScreen) {
  const device = await readDeviceOnRequest();

  if (!device) {
    return { ok: false as const, errorKey: "error.device_not_set_up" as const };
  }

  const result = await authenticateStaff(device, staffCode, pin, screen);

  if (!result.ok) {
    return result;
  }

  const { staff, session } = result;
  await writeScreenSession(screen, staff, session);

  return { ok: true as const, staff, sessionId: session.id };
}

/**
 * เขียน cookie ของ session ที่เพิ่งออก + "คนล่าสุดที่ใช้เครื่องนี้" — ใช้ทั้งล็อกอินปกติและตั้งเครื่อง
 */
async function writeScreenSession(
  screen: StaffScreen,
  staff: { id: string; name: string; role: StaffRole },
  session: { id: string; branchId: string; expiresAt: Date },
) {
  const store = await cookies();

  store.set(
    STAFF_SESSION_COOKIES[screen],
    createStaffToken({
      jti: session.id,
      sid: staff.id,
      bid: session.branchId,
      exp: session.expiresAt.getTime(),
    }),
    {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      expires: session.expiresAt,
    },
  );

  /**
   * จำไว้ว่าใครใช้เครื่องนี้ล่าสุด เพื่อโชว์บนหน้าล็อกจอครั้งถัดไป
   *
   * อยู่คนละ cookie กับ session โดยตั้งใจ เพราะอายุคนละแบบ: session ต้องหมดใน
   * 8 ชั่วโมง (กะเดียว) แต่ชื่อคนล่าสุดต้องอยู่ข้ามกะ — ถ้ายัดรวมกัน พอกดล็อกจอ
   * แล้วชื่อจะหายไปพร้อมกัน ซึ่งคือช่วงเวลาเดียวที่มันมีประโยชน์พอดี
   */
  store.set(
    lastStaffCookieName(screen),
    encodeLastStaff({ name: staff.name, role: staff.role, at: Date.now() }),
    {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: LAST_STAFF_TTL_DAYS * 24 * 60 * 60,
    },
  );
}

/** เครื่องนี้เป็นของสาขาไหน — `null` = ยังไม่ได้ตั้ง / cookie ปลอม / สาขาถูกปิด */
export async function readDeviceOnRequest(): Promise<DeviceBinding | null> {
  const store = await cookies();
  return resolveDeviceToken(store.get(DEVICE_COOKIE)?.value);
}

/**
 * ตั้งเครื่องนี้ให้สาขาบ้านของคนกรอก **แล้วล็อกอินจอที่เปิดอยู่ให้เลย** (ผู้ใช้ตัดสิน 2026-11-07)
 *
 * ลำดับ: ตรวจ (`verifyDeviceSetup`) → ปิด session ทุกจอที่ค้างอยู่ในเบราว์เซอร์นี้ (ใบเก่าเป็นของ
 * สาขาเดิม) + ล้างชื่อ "คนล่าสุด" → เขียน cookie เครื่อง → ล็อกอินจอ `screen` ผ่าน
 * `authenticateStaff()` ตัวเดียวกับแป้น PIN (ด่าน throttle · `canActInBranch` · AuditLog `staff.login`
 * อยู่ที่นั่นที่เดียว ไม่เขียนซ้ำ)
 *
 * ตำแหน่งที่เข้าจอนี้ไม่ได้ (ครัวตั้งเครื่องจากหน้า POS) = ผูกเครื่องสำเร็จแต่ **ไม่ออก session**
 * (`loggedIn: false`) — ไม่ออกแล้วค่อยเตะทิ้งแบบหน้าล็อกอิน · ล้มเหลวที่ขั้นตรวจ = ไม่แตะอะไรเลย
 */
export async function setUpDevice(input: DeviceSetupInput, screen: StaffScreen) {
  const result = await verifyDeviceSetup(input);

  if (!result.ok) {
    return result;
  }

  const store = await cookies();

  for (const each of Object.keys(STAFF_SESSION_COOKIES) as StaffScreen[]) {
    const token = store.get(STAFF_SESSION_COOKIES[each])?.value;
    const payload = token ? readToken(token) : null;

    if (payload) {
      await revokeStaffSession(payload.jti, { reason: SESSION_REVOKE_REASONS.deviceRebind });
    }

    store.delete(STAFF_SESSION_COOKIES[each]);
    store.delete(lastStaffCookieName(each));
  }

  store.set(DEVICE_COOKIE, createDeviceToken(result.branch), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: DEVICE_COOKIE_MAX_AGE_DAYS * 24 * 60 * 60,
  });

  if (!canAccessScreen(result.staff.role, screen)) {
    return { ok: true as const, branch: result.branch, staff: result.staff, loggedIn: false as const };
  }

  const device: DeviceBinding = {
    branchId: result.branch.id,
    tenantId: result.branch.tenantId,
    branchCode: result.branch.code,
    branchName: result.branch.name,
    // ใช้แค่ตรวจ PIN ด้านล่าง ไม่ได้ขึ้นจอ — ไม่ต้องโหลดคำแปลชื่อร้าน
    branchTranslations: null,
  };
  const login = await authenticateStaff(device, input.staffCode, input.pin, screen);

  // เพิ่งตรวจ PIN ผ่านเมื่อครู่ — ล้มตรงนี้ได้แค่บัญชีถูกปิดระหว่างทาง: เครื่องผูกแล้ว ให้ใส่ PIN เอง
  if (!login.ok) {
    return { ok: true as const, branch: result.branch, staff: result.staff, loggedIn: false as const };
  }

  await writeScreenSession(screen, login.staff, login.session);

  return { ok: true as const, branch: result.branch, staff: result.staff, loggedIn: true as const };
}

/**
 * ใครใช้เครื่องนี้ล่าสุด — สำหรับแสดงผลบนหน้าล็อกจอเท่านั้น
 *
 * **ห้ามเอาไปใช้ตัดสินใจเรื่องสิทธิ์** ค่านี้ไม่ได้เซ็นลายเซ็นและมาจาก cookie
 * ที่คนหน้าเครื่องแก้เองได้ (ดูเหตุผลเต็มใน lib/last-staff-cookie.ts)
 */
export async function readLastStaffOnDevice(
  screen: StaffScreen,
): Promise<LastStaffOnDevice | null> {
  const store = await cookies();
  return decodeLastStaff(store.get(lastStaffCookieName(screen))?.value);
}

/**
 * ล็อกจอ — ปิด session ของ "หน้าจอนี้" เท่านั้น
 *
 * กดล็อกจอที่เครื่อง POS แล้วจอครัวที่เปิดอยู่อีกแท็บต้องไม่ถูกเตะออกตาม
 * เพราะอาจเป็นคนละคนกด (และที่หน้าร้านจริงคือคนละเครื่อง)
 *
 * ตั้งแต่บทที่ 13b **ต้องปิดแถวใน DB ด้วย ไม่ใช่ลบแต่ cookie** — ไม่งั้นใครที่
 * ก๊อป cookie ออกไปก่อนกดล็อกจอยังใช้ต่อได้จนหมดอายุ
 */
export async function logoutStaff(screen: StaffScreen) {
  const store = await cookies();
  const token = store.get(STAFF_SESSION_COOKIES[screen])?.value;
  const payload = token ? readToken(token) : null;

  if (payload) {
    await revokeStaffSession(payload.jti, { reason: SESSION_REVOKE_REASONS.logout });
  }

  store.delete(STAFF_SESSION_COOKIES[screen]);
}

/**
 * พนักงานที่ล็อกอินอยู่ตอนนี้ "ในสาขาที่ session นี้ทำงานอยู่" — null เมื่อ cookie หาย /
 * ลายเซ็นไม่ผ่าน / หมดอายุ / ถูกยกเลิก / บัญชีถูกปิด / สาขาถูกปิด / ทำงานในสาขานั้นไม่ได้แล้ว
 *
 * เงื่อนไข "ยังใช้ได้ไหม" ทั้งหมดอยู่ที่ `loadActiveStaffSession()` ที่เดียว
 * ที่นี่ทำแค่แกะ cookie แล้วส่งต่อ
 *
 * **`screen` บังคับตั้งแต่ก้อนเชน** — เดิม /api/realtime ละไว้แล้วหยิบ cookie ใบแรกที่ใช้ได้
 * ซึ่งผิดทันทีที่เบราว์เซอร์เดียวถือ session ของสองสาขา (POS ของสาขาเครื่อง + หลังร้าน
 * ที่เจ้าของสลับไปอีกสาขา)
 *
 * ⚠ `branchId` ของผลลัพธ์คือสาขาที่ทำงานอยู่ ไม่ใช่สาขาบ้าน (ดู `toActingStaff()`)
 */
export async function getCurrentStaff(screen: StaffScreen) {
  const store = await cookies();
  const token = store.get(STAFF_SESSION_COOKIES[screen])?.value;
  const payload = token ? readToken(token) : null;

  if (!payload) {
    return null;
  }

  const session = await loadActiveStaffSession(payload.jti, screen);

  // cookie ต้องพูดตรงกับแถวใน DB ทุกช่อง — ไม่ตรงแม้ช่องเดียวคือของปลอม/ของเก่า
  if (!session || session.staffId !== payload.sid || session.branchId !== payload.bid) {
    return null;
  }

  return toActingStaff(session);
}

/**
 * สลับสาขาที่เจ้าของเชนกำลังจัดการบนจอหลังร้าน (ก้อนเชน) — ตรรกะอยู่ที่ `switchActingBranch()`
 * ที่นี่ทำแค่หา id ของใบปัจจุบันจาก cookie แล้วเขียน cookie ใบใหม่หลังทรานแซกชันสำเร็จ
 */
export async function switchBranch(targetBranchId: string) {
  const staff = await getCurrentStaff("admin");
  const store = await cookies();
  const payload = readToken(store.get(STAFF_SESSION_COOKIES.admin)?.value ?? "");

  if (!staff || !payload) {
    return { ok: false as const, errorKey: "error.session_expired" as const };
  }

  const result = await switchActingBranch(staff, payload.jti, targetBranchId, await clientIp());

  if (!result.ok) {
    return result;
  }

  store.set(
    STAFF_SESSION_COOKIES.admin,
    createStaffToken({
      jti: result.session.id,
      sid: staff.id,
      bid: result.session.branchId,
      exp: result.session.expiresAt.getTime(),
    }),
    {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      expires: result.session.expiresAt,
    },
  );

  return { ok: true as const, branch: result.branch };
}

export type CurrentStaff = NonNullable<Awaited<ReturnType<typeof getCurrentStaff>>>;
