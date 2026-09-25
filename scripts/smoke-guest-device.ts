import "dotenv/config";

import { parseDeclined, serializeDeclined, withDeclined, withoutDeclined } from "@/lib/guest-cookie";
import { addToCart, placeOrder } from "@/lib/server/cart";
import { branchTodayRangeUtc } from "@/lib/server/branch-time";
import { prisma } from "@/lib/server/db";
import {
  classifyUserAgent,
  countGuestDevicesToday,
  deleteGuestDevice,
  findGuestDevice,
  hashGuestKey,
  newGuestKey,
  upsertGuestDevice,
} from "@/lib/server/guest-device-store";
import { stopRealtime } from "@/lib/server/realtime";
import { openOrJoinServiceSession } from "@/lib/server/service-session";
import { seedHqBranch } from "@/scripts/_shared/seed-branch";

/**
 * Smoke test ของการจำเครื่องลูกค้าแบบขอความยินยอมก่อน (ขั้นที่ 4 · spec 2026-09-24-plan-guest-device-design.md)
 *
 * ทดสอบชั้นที่ไม่แตะ cookie (guest-device-store.ts · guest-cookie.ts) + placeOrder(…, { customerDeviceId })
 * โต๊ะที่ใช้: A2 (ไม่ชนชุดอื่น) · เชนทดสอบชั่วคราว slug `smk-guest-b` · ล้างทิ้งทั้งก่อนและหลัง
 */

const TABLE_ID = "seed-table-a2";
const OTHER_SLUG = "smk-guest-b";
const UA_IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";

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

/** ล้างรอบของโต๊ะทดสอบ (ออร์เดอร์ → ใบเสร็จ → การรับเงิน → รอบ) · เครื่องทดสอบ · เชนทดสอบ */
async function cleanup(deviceIds: string[]) {
  const sessions = await prisma.serviceSession.findMany({ where: { salePointId: TABLE_ID }, select: { id: true } });
  const sessionIds = sessions.map((session) => session.id);
  const payments = await prisma.payment.findMany({ where: { serviceSessionId: { in: sessionIds } }, select: { id: true } });
  await prisma.order.deleteMany({ where: { serviceSessionId: { in: sessionIds } } });
  await prisma.receipt.deleteMany({ where: { paymentId: { in: payments.map((p) => p.id) } } });
  await prisma.payment.deleteMany({ where: { id: { in: payments.map((p) => p.id) } } });
  await prisma.serviceSession.deleteMany({ where: { id: { in: sessionIds } } });
  await prisma.salePoint.update({ where: { id: TABLE_ID }, data: { status: "AVAILABLE" } });
  await prisma.customerDevice.deleteMany({ where: { id: { in: deviceIds } } });
  await prisma.tenant.deleteMany({ where: { slug: OTHER_SLUG } });
}

async function main() {
  const hq = await seedHqBranch();
  const created: string[] = [];
  await cleanup(created);

  try {
    console.log("\n── 1. แปลง user-agent เป็นหมวดหยาบ ─────────────────────────────\n");

    const cases: [string, string, string, string][] = [
      ["iPhone", UA_IPHONE, "MOBILE", "IOS"],
      ["iPad", "Mozilla/5.0 (iPad; CPU OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148", "TABLET", "IOS"],
      ["Android phone", "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/124.0 Mobile Safari/537.36", "MOBILE", "ANDROID"],
      ["Android tablet", "Mozilla/5.0 (Linux; Android 13; SM-X700) AppleWebKit/537.36 Chrome/124.0 Safari/537.36", "TABLET", "ANDROID"],
      ["Windows Chrome", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36", "DESKTOP", "WINDOWS"],
      ["Mac Safari", "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_4) AppleWebKit/605.1.15 Version/17.4 Safari/605.1.15", "DESKTOP", "MAC"],
      ["ว่าง", "", "OTHER", "OTHER"],
      ["แปลก", "curl/8.4.0", "OTHER", "OTHER"],
    ];
    for (const [label, ua, kind, os] of cases) {
      const got = classifyUserAgent(ua);
      check(`${label} → ${kind}/${os}`, got.deviceKind === kind && got.osFamily === os, `${got.deviceKind}/${got.osFamily}`);
    }

    console.log("\n── 2. กุญแจและ hash ────────────────────────────────────────────\n");

    const key = newGuestKey();
    const key2 = newGuestKey();
    check("กุญแจสุ่มยาวพอ (≥ 40 ตัวอักษร base64url) และไม่ซ้ำกัน", key.length >= 40 && key !== key2 && /^[A-Za-z0-9_-]+$/.test(key));
    check("hash คงที่ · ไม่ใช่กุญแจ · สองกุญแจได้ hash ต่างกัน", hashGuestKey(key) === hashGuestKey(key) && hashGuestKey(key) !== key && hashGuestKey(key) !== hashGuestKey(key2));

    console.log("\n── 3. บันทึกเครื่อง ────────────────────────────────────────────\n");

    const info = { ...classifyUserAgent(UA_IPHONE), locale: "vi" };
    const first = await upsertGuestDevice(hq.tenantId, hashGuestKey(key), info);
    created.push(first.id);
    const firstSeen = first.lastSeenAt.getTime();
    await new Promise((resolve) => setTimeout(resolve, 20));
    const again = await upsertGuestDevice(hq.tenantId, hashGuestKey(key), { ...info, locale: "en" });
    check("upsert ซ้ำ = แถวเดียว · lastSeenAt ขยับ · locale อัปเดต", again.id === first.id && again.lastSeenAt.getTime() > firstSeen && again.locale === "en");
    const stored = await prisma.customerDevice.findUniqueOrThrow({ where: { id: first.id } });
    check(
      "ไม่มีคอลัมน์ไหนเก็บ user-agent ดิบหรือกุญแจจริง",
      !JSON.stringify(stored).includes("iPhone OS") && !JSON.stringify(stored).includes(key),
    );

    console.log("\n── 4-5. ผูกออร์เดอร์ ───────────────────────────────────────────\n");

    // baseline ของตัวนับหน้าสรุปวันนี้ วัด **ก่อน** มีออร์เดอร์ทดสอบใด ๆ (ไม่งั้นเครื่องทดสอบถูกนับไปแล้วใน baseline)
    const branch = await prisma.branch.findUniqueOrThrow({ where: { id: hq.id } });
    const today = branchTodayRangeUtc(branch.timezone);
    const baseline = await countGuestDevicesToday(hq.id, hq.tenantId, today);

    const session = await openOrJoinServiceSession({ tableId: TABLE_ID, branchId: hq.id, pax: 2 });
    const cartInput = {
      serviceSessionId: session.id,
      branchId: hq.id,
      tableId: TABLE_ID,
      timezone: (await prisma.branch.findUniqueOrThrow({ where: { id: hq.id } })).timezone,
      menuItemId: "seed-item-water",
      quantity: 1,
      modifierIds: [],
      note: null,
    };

    await addToCart(cartInput);
    await placeOrder(session.id);
    const anonymous = await prisma.order.findFirstOrThrow({ where: { serviceSessionId: session.id }, orderBy: { createdAt: "desc" } });
    check("ส่งโดยไม่มีเครื่อง (ไม่ยินยอม) = customerDeviceId null", anonymous.customerDeviceId === null);

    const beforeLink = (await prisma.customerDevice.findUniqueOrThrow({ where: { id: first.id } })).lastSeenAt.getTime();
    await new Promise((resolve) => setTimeout(resolve, 20));
    await addToCart(cartInput);
    await placeOrder(session.id, { customerDeviceId: first.id });
    const linked = await prisma.order.findFirstOrThrow({ where: { serviceSessionId: session.id }, orderBy: { createdAt: "desc" } });
    const afterLink = (await prisma.customerDevice.findUniqueOrThrow({ where: { id: first.id } })).lastSeenAt.getTime();
    check("ส่งพร้อมเครื่อง = ผูก · lastSeenAt ขยับ", linked.customerDeviceId === first.id && afterLink > beforeLink);

    const repeat = await placeOrder(session.id, { customerDeviceId: first.id });
    const afterRepeat = (await prisma.customerDevice.findUniqueOrThrow({ where: { id: first.id } })).lastSeenAt.getTime();
    check("กดส่งซ้ำ (ไม่มีตะกร้าแล้ว) ไม่แตะเครื่อง", repeat.ok && afterRepeat === afterLink);

    await addToCart(cartInput);
    let threw = false;
    try {
      await placeOrder(session.id, { placedByStaffId: "seed-staff-server", customerDeviceId: first.id });
    } catch {
      threw = true;
    }
    check("พนักงานสั่ง + เครื่องลูกค้าพร้อมกัน = throw (ออร์เดอร์ POS ไม่ผูกเครื่อง)", threw);
    await placeOrder(session.id);

    console.log("\n── 6. แยกตามเชน ────────────────────────────────────────────────\n");

    const other = await prisma.tenant.create({ data: { slug: OTHER_SLUG, name: "Smoke guest B", menuCurrency: "VND" } });
    const inOther = await upsertGuestDevice(other.id, hashGuestKey(key), info);
    created.push(inOther.id);
    check("กุญแจเดียวกันสองเชน = สองแถว", inOther.id !== first.id);
    check(
      "หาด้วยเชน B ได้แถวของเชน B ไม่ใช่ของเชน A",
      (await findGuestDevice(other.id, hashGuestKey(key)))?.id === inOther.id &&
        (await findGuestDevice(hq.tenantId, hashGuestKey(key)))?.id === first.id,
    );
    check("เชนที่ไม่เคยยินยอม = ไม่มีแถว", (await findGuestDevice(other.id, hashGuestKey(key2))) === null);

    console.log("\n── 8. ตัวนับของหน้าสรุปวันนี้ ─────────────────────────────────────\n");


    // เครื่องใหม่: มีออร์เดอร์แค่วันนี้
    const freshDevice = await upsertGuestDevice(hq.tenantId, hashGuestKey(key2), info);
    created.push(freshDevice.id);
    await addToCart(cartInput);
    await placeOrder(session.id, { customerDeviceId: freshDevice.id });

    // เครื่อง first: ย้ายออร์เดอร์ที่ผูกไว้ไปเป็น "เมื่อวาน" แล้วสั่งใหม่วันนี้ = กลับมา
    const yesterday = new Date(today.gte.getTime() - 60 * 60 * 1000);
    await prisma.order.update({ where: { id: linked.id }, data: { placedAt: yesterday } });
    check("เวลาที่สร้างเองอยู่ก่อนวันนี้จริง (พิสูจน์ก่อนเชื่อผล)", yesterday < today.gte);
    await addToCart(cartInput);
    await placeOrder(session.id, { customerDeviceId: first.id });

    const counted = await countGuestDevicesToday(hq.id, hq.tenantId, today);
    check(
      "เครื่องที่มีออร์เดอร์เมื่อวาน+วันนี้ = กลับมา · มีแค่วันนี้ = ใหม่ (วัดส่วนต่างจาก baseline)",
      counted.returning - baseline.returning === 1 && counted.fresh - baseline.fresh === 1,
      `returning ${baseline.returning}→${counted.returning} · new ${baseline.fresh}→${counted.fresh}`,
    );

    console.log("\n── 7. ลืมเครื่อง ────────────────────────────────────────────────\n");

    const subtotalBefore = (await prisma.order.findUniqueOrThrow({ where: { id: linked.id } })).subtotal;
    await deleteGuestDevice(hq.tenantId, hashGuestKey(key));
    const orphan = await prisma.order.findUniqueOrThrow({ where: { id: linked.id } });
    check(
      "ลบแถว → ออร์เดอร์ยังอยู่ · customerDeviceId = null · ยอดไม่ขยับ",
      (await findGuestDevice(hq.tenantId, hashGuestKey(key))) === null &&
        orphan.customerDeviceId === null &&
        orphan.subtotal === subtotalBefore,
    );
    check("ลบของเชน A ไม่แตะแถวของเชน B", (await findGuestDevice(other.id, hashGuestKey(key)))?.id === inOther.id);

    console.log("\n── 9. รายการปฏิเสธใน cookie ──────────────────────────────────────\n");

    check("ค่าว่าง/เสีย = รายการว่าง (ไม่ throw)", parseDeclined(undefined).length === 0 && parseDeclined("").length === 0 && parseDeclined(",,, ;;").length === 0);
    const list = withDeclined(withDeclined([], "t1"), "t1");
    check("เพิ่มซ้ำไม่ซ้ำ", list.length === 1 && list[0] === "t1");
    check("ถอดออกได้", withoutDeclined(list, "t1").length === 0);
    const many = Array.from({ length: 25 }, (_, i) => `t${i}`).reduce((acc, id) => withDeclined(acc, id), [] as string[]);
    check("เกิน 20 ตัดตัวเก่าทิ้ง", many.length === 20 && !many.includes("t0") && many.includes("t24"));
    check("serialize → parse กลับได้ค่าเดิม", parseDeclined(serializeDeclined(many)).join() === many.join());
  } finally {
    await cleanup(created);
  }

  console.log(`\nรวม ${passed + failed} เคส — PASS ${passed} · FAIL ${failed}\n`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await stopRealtime();
    await prisma.$disconnect();
  });
