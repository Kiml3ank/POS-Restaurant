import "server-only";

import { createHash, randomBytes } from "node:crypto";

import type { DeviceKind, OsFamily } from "@/lib/generated/prisma/enums";
import { prisma } from "@/lib/server/db";

/**
 * ตรรกะของการจำเครื่องลูกค้า (ขั้นที่ 4) — ส่วนที่ **ไม่แตะ cookie** เพื่อให้ smoke เรียกตรงได้
 * (คู่กับ `guest-device.ts` ที่บาง ๆ และแตะ cookie · กฎของ lib/server/CLAUDE.md)
 *
 * หลักการ: เก็บน้อยที่สุดที่ขั้นที่ 5 ต้องใช้ · ไม่เก็บ user-agent ดิบ/IP · ไม่เก็บกุญแจจริง
 * · มีแถว = ลูกค้ายินยอมกับเชนนี้แล้ว (ไม่มีคอลัมน์ "consent" แยก — ลบแถว = ถอนความยินยอม)
 */

/** กุญแจสุ่ม 32 ไบต์ (base64url) — อยู่ใน cookie ของเครื่องเท่านั้น */
export function newGuestKey(): string {
  return randomBytes(32).toString("base64url");
}

/**
 * ฐานเก็บ SHA-256 ของกุญแจ ไม่ใช่ตัวกุญแจ — ข้อมูลในฐานหลุดออกไปก็เอาไปปลอมเป็นเครื่องนั้นไม่ได้
 * ไม่ต้องใส่ salt: กุญแจสุ่ม 256 บิต เดาย้อนจาก hash ไม่ได้อยู่แล้ว (ต่างจากรหัสผ่านที่คนตั้งเอง)
 */
export function hashGuestKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

/**
 * user-agent → หมวดหยาบ แล้วทิ้งสตริงดิบ
 *
 * กฎง่าย ๆ ไม่ลง library โดยตั้งใจ — ยิ่งแยกละเอียด (รุ่นเครื่อง/เวอร์ชัน) ยิ่งกลายเป็นลายนิ้วมือของเครื่อง
 * ซึ่งเกินสิ่งที่ลูกค้ายินยอม · iPad รุ่นใหม่ที่ส่ง UA แบบ Mac จะถูกนับเป็น DESKTOP — ยอมรับความหยาบนี้
 */
export function classifyUserAgent(ua: string): { deviceKind: DeviceKind; osFamily: OsFamily } {
  const osFamily: OsFamily = /iPhone|iPad|iPod/.test(ua)
    ? "IOS"
    : /Android/.test(ua)
      ? "ANDROID"
      : /Windows/.test(ua)
        ? "WINDOWS"
        : /Macintosh|Mac OS X/.test(ua)
          ? "MAC"
          : "OTHER";

  const deviceKind: DeviceKind = /iPad/.test(ua)
    ? "TABLET"
    : /iPhone|iPod/.test(ua)
      ? "MOBILE"
      : /Android/.test(ua)
        ? /Mobile/.test(ua)
          ? "MOBILE"
          : "TABLET"
        : osFamily === "WINDOWS" || osFamily === "MAC"
          ? "DESKTOP"
          : "OTHER";

  return { deviceKind, osFamily };
}

type DeviceInfo = { deviceKind: DeviceKind; osFamily: OsFamily; locale: string };

/** ยินยอม = สร้างแถว (หรือยืนยันซ้ำ = อัปเดตเวลา/ข้อมูลหยาบ) */
export async function upsertGuestDevice(tenantId: string, keyHash: string, info: DeviceInfo) {
  const now = new Date();

  return prisma.customerDevice.upsert({
    where: { tenantId_keyHash: { tenantId, keyHash } },
    create: { tenantId, keyHash, ...info, consentedAt: now, firstSeenAt: now, lastSeenAt: now },
    update: { ...info, lastSeenAt: now },
  });
}

export async function findGuestDevice(tenantId: string, keyHash: string) {
  return prisma.customerDevice.findUnique({ where: { tenantId_keyHash: { tenantId, keyHash } } });
}

/**
 * "Quên thiết bị này" — ลบแถวของเชนนี้ · ออร์เดอร์เดิมยังอยู่ครบ (`SetNull`) ยอดเงินไม่ขยับ
 * ไม่แตะแถวของเชนอื่น แม้กุญแจจะเป็นตัวเดียวกัน
 */
export async function deleteGuestDevice(tenantId: string, keyHash: string): Promise<void> {
  await prisma.customerDevice.deleteMany({ where: { tenantId, keyHash } });
}

/**
 * เครื่องที่มาวันนี้ที่ร้านนี้: กลับมา (ออร์เดอร์แรกในเชนก่อนวันนี้) / ใหม่ (ออร์เดอร์แรกวันนี้)
 *
 * นับจาก `Order.placedAt` — แหล่งความจริงเดียว ไม่มีคอลัมน์ตัวนับ · ออร์เดอร์แรกนับทั้งเชน
 * (ลูกค้าที่เคยไปร้านอื่นในเชนแล้วมาร้านนี้ครั้งแรก = "กลับมา" ในความหมายของเชน)
 */
export async function countGuestDevicesToday(
  branchId: string,
  tenantId: string,
  today: { gte: Date; lt: Date },
): Promise<{ returning: number; fresh: number }> {
  const visitedToday = await prisma.order.groupBy({
    by: ["customerDeviceId"],
    where: { branchId, customerDeviceId: { not: null }, placedAt: { gte: today.gte, lt: today.lt } },
  });
  const deviceIds = visitedToday.map((row) => row.customerDeviceId).filter((id): id is string => id !== null);

  if (deviceIds.length === 0) {
    return { returning: 0, fresh: 0 };
  }

  const firstOrders = await prisma.order.groupBy({
    by: ["customerDeviceId"],
    where: { customerDeviceId: { in: deviceIds }, customerDevice: { tenantId } },
    _min: { placedAt: true },
  });

  const returning = firstOrders.filter((row) => row._min.placedAt !== null && row._min.placedAt < today.gte).length;

  return { returning, fresh: deviceIds.length - returning };
}
