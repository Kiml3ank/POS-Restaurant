import "dotenv/config";

import { MENU_IMAGE_MAX_BYTES, detectImageType } from "@/lib/menu-image";
import { prisma } from "@/lib/server/db";
import { getMenuImage, saveMenuImage } from "@/lib/server/menu-image";
import type { CurrentStaff } from "@/lib/server/staff-session";

/**
 * Smoke test ของรูปเมนูที่อัปโหลดจากหลังร้าน (2026-09-26)
 *
 *     npm run smoke:menu-images
 *
 * สิ่งที่ต้องพิสูจน์:
 *   1. อัปได้เฉพาะตำแหน่งที่แก้เมนูได้ (`canEditMenu`) — ครัว/พนักงานเสิร์ฟไม่ได้
 *   2. ชนิดไฟล์ตัดสินจาก **magic bytes** — JPEG/PNG/WebP ผ่าน · SVG/ข้อความ/ไฟล์ว่างไม่ผ่าน
 *      (SVG มีสคริปต์ได้ = XSS บนโดเมนเรา · Content-Type ที่ client ส่งมาเชื่อไม่ได้)
 *   3. เกิน MENU_IMAGE_MAX_BYTES ไม่ผ่าน · เท่ากับเพดานพอดีผ่าน
 *   4. bytes ที่อ่านกลับตรงกับที่อัปทุกไบต์ · tenantId มาจากพนักงาน · id ที่ไม่มี = null
 *
 * ลบแถวที่ชุดนี้สร้างทิ้งตอนจบเสมอ (จับจาก id ที่ได้คืน)
 */

let passed = 0;
let failed = 0;

function check(label: string, ok: boolean, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
  if (ok) {
    passed += 1;
  } else {
    failed += 1;
    process.exitCode = 1;
  }
}

async function loadStaff(id: string): Promise<CurrentStaff> {
  return prisma.staff.findUniqueOrThrow({ where: { id }, include: { branch: true } });
}

/** ไฟล์ตัวอย่างสร้างจาก magic bytes + ไบต์สุ่มต่อท้าย — ไม่ต้องเป็นรูปที่เปิดได้จริง ด่านตรวจแค่หัวไฟล์ */
function withHeader(header: number[], totalBytes: number) {
  const bytes = new Uint8Array(totalBytes);
  bytes.set(header);
  for (let i = header.length; i < totalBytes; i += 1) bytes[i] = (i * 31) % 256;
  return bytes;
}

const JPEG = [0xff, 0xd8, 0xff, 0xe0];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
// "RIFF" + ขนาด 4 ไบต์ + "WEBP"
const WEBP = [0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50];

async function main() {
  const created: string[] = [];
  const owner = await loadStaff("seed-staff-owner");
  const kitchen = await loadStaff("seed-staff-kitchen");
  const server = await loadStaff("seed-staff-server");

  try {
    // ── 1. detectImageType (ใช้ทั้งฟอร์มและ server) ──────────────────────
    check("detect: JPEG", detectImageType(withHeader(JPEG, 64)) === "image/jpeg");
    check("detect: PNG", detectImageType(withHeader(PNG, 64)) === "image/png");
    check("detect: WebP", detectImageType(withHeader(WEBP, 64)) === "image/webp");
    check(
      "detect: SVG = null",
      detectImageType(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')) === null,
    );
    check("detect: RIFF ที่ไม่ใช่ WEBP (WAV) = null", detectImageType(withHeader([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45], 64)) === null);
    check("detect: ไฟล์สั้นกว่าหัว = null", detectImageType(new Uint8Array([0xff, 0xd8])) === null);

    // ── 2. สิทธิ์ ──────────────────────────────────────────────────────────
    const byKitchen = await saveMenuImage(kitchen, withHeader(JPEG, 256));
    check("ครัวอัปไม่ได้", !byKitchen.ok && byKitchen.errorKey === "error.cannot_edit_item", byKitchen.ok ? "ok" : byKitchen.errorKey);
    const byServer = await saveMenuImage(server, withHeader(JPEG, 256));
    check("พนักงานเสิร์ฟอัปไม่ได้", !byServer.ok && byServer.errorKey === "error.cannot_edit_item", byServer.ok ? "ok" : byServer.errorKey);

    // ── 3. ชนิดไฟล์ / ขนาด ─────────────────────────────────────────────────
    const svg = await saveMenuImage(owner, new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'/>"));
    check("SVG ถูกปฏิเสธ", !svg.ok && svg.errorKey === "error.image_type_invalid", svg.ok ? "ok" : svg.errorKey);
    const text = await saveMenuImage(owner, new TextEncoder().encode("hello, not an image"));
    check("ไฟล์ข้อความถูกปฏิเสธ", !text.ok && text.errorKey === "error.image_type_invalid", text.ok ? "ok" : text.errorKey);
    const empty = await saveMenuImage(owner, new Uint8Array(0));
    check("ไฟล์ว่างถูกปฏิเสธ", !empty.ok && empty.errorKey === "error.image_missing", empty.ok ? "ok" : empty.errorKey);
    const tooBig = await saveMenuImage(owner, withHeader(PNG, MENU_IMAGE_MAX_BYTES + 1));
    check("เกินเพดาน 1 ไบต์ถูกปฏิเสธ", !tooBig.ok && tooBig.errorKey === "error.image_too_large", tooBig.ok ? "ok" : tooBig.errorKey);

    const atLimit = await saveMenuImage(owner, withHeader(PNG, MENU_IMAGE_MAX_BYTES));
    check("เท่ากับเพดานพอดีผ่าน", atLimit.ok, atLimit.ok ? "" : atLimit.errorKey);
    if (atLimit.ok) created.push(atLimit.data.id);

    // ── 4. บันทึกแล้วอ่านกลับ ────────────────────────────────────────────
    for (const [label, header, mime] of [
      ["JPEG", JPEG, "image/jpeg"],
      ["PNG", PNG, "image/png"],
      ["WebP", WEBP, "image/webp"],
    ] as const) {
      const bytes = withHeader([...header], 5000);
      const saved = await saveMenuImage(owner, bytes);
      check(`${label}: บันทึกได้`, saved.ok, saved.ok ? "" : saved.errorKey);
      if (!saved.ok) continue;
      created.push(saved.data.id);

      check(`${label}: url = /api/menu-images/<id>`, saved.data.url === `/api/menu-images/${saved.data.id}`, saved.data.url);

      const read = await getMenuImage(saved.data.id);
      check(`${label}: อ่านกลับได้ mimeType ถูก`, read?.mimeType === mime, read?.mimeType);
      check(
        `${label}: bytes ตรงกันทุกไบต์`,
        !!read && read.data.length === bytes.length && read.data.every((b, i) => b === bytes[i]),
        `${read?.data.length}`,
      );
    }

    const row = created[0] ? await prisma.menuImage.findUnique({ where: { id: created[0] } }) : null;
    check("tenantId มาจากพนักงาน", row?.tenantId === owner.tenantId);
    check("บันทึกคนอัป", row?.uploadedByStaffId === owner.id);
    check("byteSize ตรงกับขนาดไฟล์", row?.byteSize === MENU_IMAGE_MAX_BYTES, `${row?.byteSize}`);

    check("id ที่ไม่มี = null", (await getMenuImage("does-not-exist")) === null);
  } finally {
    await prisma.menuImage.deleteMany({ where: { id: { in: created } } });
    await prisma.$disconnect();
  }

  console.log(`\nรวม ${passed + failed} เคส — PASS ${passed} · FAIL ${failed}\n`);
}

main().catch(async (error) => {
  console.error(error);
  process.exitCode = 1;
  await prisma.$disconnect();
});
