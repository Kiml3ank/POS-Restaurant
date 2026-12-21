import "server-only";

import sharp from "sharp";

import { MENU_IMAGE_MAX_BYTES, detectImageType, menuImageUrl } from "@/lib/menu-image";
import { canEditMenu } from "@/lib/rbac";
import { prisma } from "@/lib/server/db";
import type { CurrentStaff } from "@/lib/server/staff-session";

/**
 * รูปเมนูที่อัปโหลดจากหลังร้าน (2026-09-26 · spec `archive/report/2026-09-26-plan-menu-photos.md`)
 *
 * เก็บ bytes ในตาราง `MenuImage` แล้วคืน URL ไปเติมในช่อง `imageUrl` ของฟอร์มเมนู — **การผูกรูปกับเมนูไปทางบันทึกเมนูเดิม**
 * (`upsertMenuItem()` · สิทธิ์เชน/ร้าน · AuditLog) ไฟล์นี้จึงไม่แตะ `MenuItem` และไม่เขียน AuditLog เอง
 * (อัปแล้วไม่กดบันทึก = ไม่มีอะไรเปลี่ยนบนเมนู · แถวกำพร้าเล็กและไม่กระทบใคร)
 *
 * ไม่แตะ `cookies()` — route handler หาพนักงานแล้วส่งเข้ามา (smoke เรียกตรงได้)
 */

export type MenuImageResult =
  | { ok: true; data: { id: string; url: string } }
  | {
      ok: false;
      errorKey: "error.cannot_edit_item" | "error.image_missing" | "error.image_too_large" | "error.image_type_invalid";
    };

export async function saveMenuImage(staff: CurrentStaff, bytes: Uint8Array): Promise<MenuImageResult> {
  // ซ่อนปุ่มไม่ใช่การกันสิทธิ์ — route ถูกยิง POST ตรงได้
  if (!canEditMenu(staff.role)) {
    return { ok: false, errorKey: "error.cannot_edit_item" };
  }

  if (bytes.length === 0) {
    return { ok: false, errorKey: "error.image_missing" };
  }

  if (bytes.length > MENU_IMAGE_MAX_BYTES) {
    return { ok: false, errorKey: "error.image_too_large" };
  }

  const mimeType = detectImageType(bytes);

  if (!mimeType) {
    return { ok: false, errorKey: "error.image_type_invalid" };
  }

  const row = await prisma.menuImage.create({
    data: {
      // เชนจากพนักงานเสมอ ไม่รับจากฟอร์ม
      tenantId: staff.tenantId,
      mimeType,
      byteSize: bytes.length,
      isCutout: await isCutoutImage(bytes),
      data: Buffer.from(bytes),
      uploadedByStaffId: staff.id,
    },
    select: { id: true },
  });

  return { ok: true, data: { id: row.id, url: menuImageUrl(row.id) } };
}

/** ใช้เสิร์ฟไฟล์เท่านั้น — ไม่ต้องล็อกอิน (ลูกค้าเห็นรูปเมนู) · id เป็น cuid เดาไม่ได้ */
export async function getMenuImage(id: string): Promise<{ mimeType: string; data: Uint8Array } | null> {
  const row = await prisma.menuImage.findUnique({
    where: { id },
    select: { mimeType: true, data: true },
  });

  return row ? { mimeType: row.mimeType, data: new Uint8Array(row.data) } : null;
}

/**
 * รูปตัดพื้นหลังแล้วหรือยัง = มีช่องโปร่งใส **และ** มุมทั้งสี่โปร่งใส (alpha < 16)
 * — PNG รูปถ่ายธรรมดาที่บังเอิญมี alpha แต่ทึบทั้งรูปจะได้ false · อ่านไฟล์ไม่ออก = false (ไม่ทำให้อัปโหลดล้ม)
 */
export async function isCutoutImage(bytes: Uint8Array): Promise<boolean> {
  try {
    const image = sharp(bytes);
    const meta = await image.metadata();
    if (!meta.hasAlpha || !meta.width || !meta.height) {
      return false;
    }
    const { data, info } = await image.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const alphaAt = (x: number, y: number) => data[(y * info.width + x) * info.channels + info.channels - 1];
    const last = { x: info.width - 1, y: info.height - 1 };
    return [alphaAt(0, 0), alphaAt(last.x, 0), alphaAt(0, last.y), alphaAt(last.x, last.y)].every((alpha) => alpha < 16);
  } catch {
    return false;
  }
}
