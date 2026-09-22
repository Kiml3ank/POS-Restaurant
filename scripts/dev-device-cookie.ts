import "dotenv/config";

import { DEVICE_COOKIE } from "@/lib/device-cookie";
import { prisma } from "@/lib/server/db";
import { createDeviceToken } from "@/lib/server/device-binding";

/**
 * ออก cookie "เครื่องของสาขา" ไว้ทดสอบหน้าล็อกอินด้วย curl / audit:screens (ก้อนเชน)
 * (คู่กับ `dev:staff-cookie` ที่ออก session พนักงาน)
 *
 *     npm run -s dev:device-cookie HQ             # เชน sen-vang เป็นค่าเริ่มต้น
 *     npm run -s dev:device-cookie Q7 sen-vang
 *     curl -H "Cookie: pos_device=<token>" http://localhost:3002/pos/login
 *
 * ข้ามการตรวจ PIN ของเจ้าของ/ผู้จัดการทั้งหมด — ใช้ได้เฉพาะเครื่อง dev
 * token พิมพ์ออก stdout · ข้อความอื่นออก stderr (จึงเก็บใส่ตัวแปรใน shell ได้ตรง ๆ)
 */
async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("สคริปต์นี้ใช้ได้เฉพาะเครื่อง dev");
  }

  const branchCode = (process.argv[2] ?? "").trim().toUpperCase();
  const slug = (process.argv[3] ?? "sen-vang").trim().toLowerCase();

  if (!branchCode) {
    console.error("ใช้: npm run -s dev:device-cookie <รหัสสาขา> [รหัสเชน]");
    process.exit(1);
  }

  const branch = await prisma.branch.findFirst({
    where: { code: branchCode, tenant: { slug } },
    select: { id: true, tenantId: true, name: true, isActive: true },
  });

  if (!branch) {
    throw new Error(`ไม่พบสาขา ${branchCode} ในเชน ${slug}`);
  }

  if (!branch.isActive) {
    throw new Error(`สาขา ${branchCode} ถูกปิดอยู่ — cookie ของสาขาที่ปิดใช้ไม่ได้`);
  }

  console.error(`${branch.name} · cookie ${DEVICE_COOKIE}`);
  console.log(createDeviceToken(branch));
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
