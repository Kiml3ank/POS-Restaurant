import "server-only";

import { headers } from "next/headers";

/**
 * โดเมนที่ QR ควรชี้ไป — `APP_ORIGIN` ถ้าตั้งไว้ (โดเมนจริง / IP ในวง LAN / URL tunnel ตอนสาธิต)
 * ไม่งั้นใช้โดเมนของ request ที่กำลังเปิดหน้านี้อยู่
 *
 * ใช้ร่วม: แผ่น QR โต๊ะ (`/admin/settings/qr`) · QR ธนาคารสาธิตบนหน้าคิดเงิน (2026-11-07)
 * ⚠ เปิดจอด้วย `localhost` แล้ว QR จะชี้ `localhost` ซึ่งมือถือสแกนแล้วเข้าไม่ได้ — ตอนสาธิตตั้ง `APP_ORIGIN`
 */
export async function appOrigin(): Promise<string> {
  if (process.env.APP_ORIGIN) {
    return process.env.APP_ORIGIN.replace(/\/+$/, "");
  }

  const store = await headers();
  const host = store.get("x-forwarded-host") ?? store.get("host") ?? "localhost:3000";
  const proto = store.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}
