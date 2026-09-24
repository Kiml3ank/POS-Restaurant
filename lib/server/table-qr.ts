import "server-only";

import QRCode from "qrcode";

import { prisma } from "@/lib/server/db";
import { customerTableUrl } from "@/lib/table-qr";

/**
 * การ์ด QR สำหรับพิมพ์ตั้งบนโต๊ะ (หน้า /admin/settings/qr)
 *
 * - เฉพาะจุดขาย **DINE_IN ที่เปิดใช้งาน** — เคาน์เตอร์/ช่องไรเดอร์ลูกค้าสแกนไม่ได้โดยตั้งใจ
 *   (`resolveCustomerContext()` ปฏิเสธอยู่แล้ว) พิมพ์ไปก็เป็นป้ายที่สแกนแล้วเจอหน้าผิดพลาด
 * - กรองด้วย `branchId` ของคนที่ดูเสมอ — `onlyId` จาก URL เชื่อไม่ได้ (โต๊ะของร้านอื่นได้ผลว่าง ไม่ใช่ error)
 * - รูป QR สร้างบน server เป็น SVG — ไม่ส่งรหัสโต๊ะไปให้บริการภายนอกวาดรูป
 * - `origin` ส่งเข้ามา ไม่อ่าน header ที่นี่ (ให้ smoke เรียกตรงได้ — กฎของ lib/server)
 */
export async function buildQrCards(branchId: string, origin: string, onlyId: string | null) {
  const points = await prisma.salePoint.findMany({
    where: {
      branchId,
      kind: "DINE_IN",
      isActive: true,
      ...(onlyId ? { id: onlyId } : {}),
    },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { id: true, name: true, tableCode: true },
  });

  return Promise.all(
    points.map(async (point) => {
      const url = customerTableUrl(origin, point.tableCode);
      // ระดับแก้ผิด M = ทนรอยเปื้อน/พับบนโต๊ะได้พอ โดยจุดยังไม่ละเอียดจนกล้องมือถือเก่าอ่านไม่ออก
      const svg = await QRCode.toString(url, { type: "svg", errorCorrectionLevel: "M", margin: 1 });
      return { ...point, url, svg };
    }),
  );
}

export type QrCard = Awaited<ReturnType<typeof buildQrCards>>[number];
