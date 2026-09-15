import { prisma } from "@/lib/server/db";

/** รหัสเชน/สาขาของ seed — ต้องตรงกับ prisma/seed.ts */
export const SEED_TENANT_SLUG = "sen-vang";
export const SEED_HQ_CODE = "HQ";
export const SEED_SECOND_CODE = "Q7";

/**
 * สาขา HQ ของเชนใน seed — smoke/dev ที่เคยใช้ `branch.findFirstOrThrow()` ต้องใช้ตัวนี้แทน
 *
 * `findFirstOrThrow()` ที่ไม่มี where/orderBy คืนแถวไหนก็ได้ พอมีสาขาที่สอง
 * เทสต์จะเขียวบ้างแดงบ้างแบบสุ่มโดยไม่มีใครแก้โค้ดเลย (spec เชน §4 ข้อ 6)
 */
export function seedHqBranch() {
  return prisma.branch.findFirstOrThrow({
    where: { code: SEED_HQ_CODE, tenant: { slug: SEED_TENANT_SLUG } },
  });
}
