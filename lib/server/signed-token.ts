import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * เซ็น/อ่าน payload ด้วย HMAC-SHA256 + `AUTH_SECRET` — **ที่เดียวของทั้งระบบ**
 *
 * ย้ายมาจาก staff-session.ts ตอนก้อนเชน เพราะ cookie ของเครื่อง (device-binding.ts)
 * ใช้กุญแจและรูปแบบเดียวกัน — โค้ดเซ็นลายเซ็นสองสำเนาคือสองที่ที่วันหนึ่งจะเพี้ยนออกจากกัน
 *
 * รูปแบบ: base64url(JSON).base64url(hmac)
 *
 * ⚠ ไฟล์นี้ตอบได้แค่ "เราเซ็นเองจริง" — **ผู้เรียกต้องตรวจรูปร่าง payload เองเสมอ**
 * token พนักงานกับ token เครื่องใช้กุญแจเดียวกัน ตัวที่กันไม่ให้ยัดสลับช่องกันได้คือ
 * การตรวจฟิลด์ (`jti` ของพนักงาน · `typ: "device"` ของเครื่อง) — มีเทสต์ใน smoke:chain
 */

function authSecret(): string {
  const secret = process.env.AUTH_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error("ไม่พบ AUTH_SECRET (หรือสั้นเกินไป) — ดูวิธีสร้างค่าใหม่ที่ .env.example");
  }

  return secret;
}

const sign = (data: string) => createHmac("sha256", authSecret()).update(data).digest("base64url");

export function signPayload(payload: unknown): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${sign(body)}`;
}

/** คืน payload ที่ลายเซ็นผ่าน — `null` เมื่อรูปแบบผิด ลายเซ็นไม่ตรง หรือ JSON อ่านไม่ออก */
export function readSignedPayload(token: string): unknown {
  const [body, signature] = token.split(".");

  if (!body || !signature) {
    return null;
  }

  const expected = Buffer.from(sign(body));
  const actual = Buffer.from(signature);

  // เทียบลายเซ็นแบบ timing-safe เหมือนตอนเทียบ PIN
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    return null;
  }

  try {
    return JSON.parse(Buffer.from(body, "base64url").toString());
  } catch {
    return null;
  }
}
