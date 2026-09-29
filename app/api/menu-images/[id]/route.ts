import { getMenuImage } from "@/lib/server/menu-image";

/**
 * เสิร์ฟรูปเมนู — **ไม่ต้องล็อกอิน** (ลูกค้าที่สแกน QR ต้องเห็น · รูปเมนูไม่ใช่ความลับ · id เป็น cuid เดาไม่ได้)
 *
 * - cache ได้ตลอดกาล (`immutable`): อัปรูปใหม่ = id ใหม่ = URL ใหม่ ไม่มีวันที่ bytes ของ id เดิมเปลี่ยน
 * - `nosniff` + Content-Type จากที่ตรวจ magic bytes ตอนอัป — เบราว์เซอร์ห้ามเดาชนิดเอง
 * - `next/image` ย่อรูปผ่าน `/_next/image` โดยดึงจาก route นี้ (path ภายใน ไม่มี query string)
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const image = await getMenuImage(id);

  if (!image) {
    return new Response("Not found", { status: 404 });
  }

  return new Response(Buffer.from(image.data), {
    headers: {
      "Content-Type": image.mimeType,
      "Content-Length": String(image.data.length),
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
