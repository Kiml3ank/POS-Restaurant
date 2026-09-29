import { NextResponse, type NextRequest } from "next/server";

import { saveMenuImage } from "@/lib/server/menu-image";
import { getCurrentStaff } from "@/lib/server/staff-session";

/**
 * อัปโหลดรูปเมนูจากฟอร์มหลังร้าน — multipart ช่อง `file`
 *
 * เป็น Route Handler ไม่ใช่ Server Action เพราะ Server Action จำกัด body 1 MB (ต้องไปขยายทั้งแอป)
 * · ตรวจ session จอ admin เอง (ยิง POST ตรงได้) · สิทธิ์/ชนิดไฟล์/ขนาดตัดสินที่ `saveMenuImage()`
 * · คืน JSON `{ ok, url }` หรือ `{ ok: false, errorKey }` — หน้าจอแปลเอง (ไม่คืนประโยค)
 */
export async function POST(request: NextRequest) {
  const staff = await getCurrentStaff("admin");

  if (!staff) {
    return NextResponse.json({ ok: false, errorKey: "error.cannot_edit_item" }, { status: 401 });
  }

  let file: FormDataEntryValue | null = null;

  try {
    file = (await request.formData()).get("file");
  } catch {
    // body ไม่ใช่ multipart / ขาดกลางทาง
  }

  if (!(file instanceof Blob)) {
    return NextResponse.json({ ok: false, errorKey: "error.image_missing" }, { status: 400 });
  }

  const result = await saveMenuImage(staff, new Uint8Array(await file.arrayBuffer()));

  if (!result.ok) {
    const status = result.errorKey === "error.cannot_edit_item" ? 403 : result.errorKey === "error.image_too_large" ? 413 : 400;
    return NextResponse.json(result, { status });
  }

  return NextResponse.json({ ok: true, url: result.data.url });
}
