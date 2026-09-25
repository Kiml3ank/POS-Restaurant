import "server-only";

import { cookies, headers } from "next/headers";

import {
  GUEST_COOKIE_MAX_AGE,
  GUEST_DECLINED_COOKIE,
  GUEST_KEY_COOKIE,
  parseDeclined,
  serializeDeclined,
  withDeclined,
  withoutDeclined,
} from "@/lib/guest-cookie";
import {
  classifyUserAgent,
  deleteGuestDevice,
  findGuestDevice,
  hashGuestKey,
  newGuestKey,
  upsertGuestDevice,
} from "@/lib/server/guest-device-store";
import { getLocale } from "@/lib/server/locale";

/**
 * ตัวบาง ๆ ที่แตะ cookie ของการจำเครื่องลูกค้า (ขั้นที่ 4 · opt-in) — ตรรกะอยู่ใน guest-device-store.ts
 *
 * สถานะของเครื่องต่อเชนหนึ่ง: `consented` (มีแถวในฐาน) · `declined` (เชนนี้อยู่ในรายการปฏิเสธ) ·
 * `unknown` (ยังไม่ได้ถาม → หน้าเมนูโชว์ banner) · **ไม่ยินยอม = ไม่มีอะไรถูกเขียนลงฐานเลย**
 */
export type GuestConsent = "consented" | "declined" | "unknown";

const COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: GUEST_COOKIE_MAX_AGE,
};

export async function getGuestConsent(tenantId: string): Promise<GuestConsent> {
  const store = await cookies();

  if (await currentGuestDeviceId(tenantId)) {
    return "consented";
  }

  return parseDeclined(store.get(GUEST_DECLINED_COOKIE)?.value).includes(tenantId) ? "declined" : "unknown";
}

/** เครื่องที่ยินยอมกับเชนนี้ — null = ไม่ยินยอม (ออร์เดอร์จะไม่ถูกผูก) */
export async function currentGuestDeviceId(tenantId: string): Promise<string | null> {
  const key = (await cookies()).get(GUEST_KEY_COOKIE)?.value;

  if (!key) {
    return null;
  }

  return (await findGuestDevice(tenantId, hashGuestKey(key)))?.id ?? null;
}

/**
 * กด "Đồng ý" — ใช้กุญแจเดิมของเครื่องถ้ามี (ยินยอมกับเชนอื่นไว้แล้ว) ไม่งั้นออกใหม่
 * user-agent อ่านตรงนี้แล้วแปลงเป็นหมวดหยาบทันที สตริงดิบไม่ออกจากฟังก์ชันนี้
 */
export async function acceptGuestTracking(tenantId: string): Promise<void> {
  const store = await cookies();
  const key = store.get(GUEST_KEY_COOKIE)?.value ?? newGuestKey();
  const ua = (await headers()).get("user-agent") ?? "";

  await upsertGuestDevice(tenantId, hashGuestKey(key), {
    ...classifyUserAgent(ua),
    locale: await getLocale(),
  });

  store.set(GUEST_KEY_COOKIE, key, COOKIE_OPTIONS);
  store.set(
    GUEST_DECLINED_COOKIE,
    serializeDeclined(withoutDeclined(parseDeclined(store.get(GUEST_DECLINED_COOKIE)?.value), tenantId)),
    COOKIE_OPTIONS,
  );
}

/** กด "Không" — จำไว้ว่าไม่ต้องถามเชนนี้อีก · ไม่มีอะไรลงฐาน */
export async function declineGuestTracking(tenantId: string): Promise<void> {
  const store = await cookies();
  store.set(
    GUEST_DECLINED_COOKIE,
    serializeDeclined(withDeclined(parseDeclined(store.get(GUEST_DECLINED_COOKIE)?.value), tenantId)),
    COOKIE_OPTIONS,
  );
}

/**
 * "Quên thiết bị này" — ลบแถวของเชนนี้ (ออร์เดอร์ยังอยู่ ยกเลิกแค่การผูก) แล้วจำเป็นการปฏิเสธ
 * ไม่ลบ cookie กุญแจ: เครื่องอาจยังยินยอมกับเชนอื่นอยู่ (ไม่มีแถวของเชนนี้ = ไม่ผูกอะไรกับเชนนี้แล้ว)
 */
export async function forgetGuestDevice(tenantId: string): Promise<void> {
  const key = (await cookies()).get(GUEST_KEY_COOKIE)?.value;

  if (key) {
    await deleteGuestDevice(tenantId, hashGuestKey(key));
  }

  await declineGuestTracking(tenantId);
}
