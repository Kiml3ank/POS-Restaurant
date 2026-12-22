import "dotenv/config";

import { canBindDevice, canEditChainInfo, canManageChain, isStaffScreen } from "@/lib/rbac";
import { DOCUMENT_SERIES } from "@/lib/receipt";
import { getTableBill } from "@/lib/server/billing";
import { addToCart, placeOrder } from "@/lib/server/cart";
import { createBranch, getChainOverview, switchActingBranch } from "@/lib/server/chain";
import { prisma } from "@/lib/server/db";
import { takePayment } from "@/lib/server/payment";
import { openTableByStaff } from "@/lib/server/pos";
import { updateBusinessInfo } from "@/lib/server/settings";
import { listChainOwnersOutsideBranch } from "@/lib/server/staff-admin";
import {
  createDeviceToken,
  resolveDeviceToken,
  verifyDeviceSetup,
} from "@/lib/server/device-binding";
import { hashPin } from "@/lib/server/pin";
import { signPayload } from "@/lib/server/signed-token";
import { authenticateStaff } from "@/lib/server/staff-login";
import {
  MAX_FAILED_ATTEMPTS,
  clearLoginThrottle,
  recordFailedLogin,
} from "@/lib/server/staff-login-throttle";
import { createStaffToken, type CurrentStaff } from "@/lib/server/staff-session";
import {
  createStaffSession,
  loadActiveStaffSession,
  toActingStaff,
} from "@/lib/server/staff-session-store";
import { openOrJoinServiceSession } from "@/lib/server/service-session";
import {
  SEED_SECOND_CODE,
  SEED_TENANT_SLUG,
  seedHqBranch,
} from "@/scripts/_shared/seed-branch";

/**
 * Smoke test ของเชน — เจ้าของเดียวหลายสาขา (spec 2026-09-14-plan-chain-design.md)
 *
 *     npm run smoke:chain
 *
 * ── สิ่งที่ชุดนี้ต้องพิสูจน์ ──────────────────────────────────────────────
 *   1. รหัสพนักงานไม่ซ้ำ **ทั้งเชน** แต่ซ้ำข้ามเชนได้
 *   2. เครื่องผูกกับสาขาเดียว และคนตั้งเครื่องต้องเป็นเจ้าของ/ผู้จัดการของสาขานั้น
 *   3. คนของสาขา A แตะสาขา B ไม่ได้ · เจ้าของเชนทำงานได้ทุกสาขา
 *
 * สร้างเชนชั่วคราวที่สอง (`smoke-chain-x`) เพื่อทดสอบการแยกเชน แล้วลบทิ้งใน finally
 */

const OTHER_SLUG = "smoke-chain-x";

/** พนักงาน seed ที่ชุดนี้ใช้ — ล้าง session/log/ตัวนับของคนกลุ่มนี้ที่เกิด "ระหว่างรอบนี้" เท่านั้น */
const SEED_STAFF = {
  owner: { id: "seed-staff-owner", code: "001", pin: "1234" },
  cashierHq: { id: "seed-staff-cashier", code: "002", pin: "2345" },
  managerQ7: { id: "seed-q7-manager", code: "101", pin: "5678" },
  cashierQ7: { id: "seed-q7-cashier", code: "102", pin: "6789" },
  kitchenHq: { id: "seed-staff-kitchen", code: "004", pin: "4567" },
};
const SEED_IDS = Object.values(SEED_STAFF).map((staff) => staff.id);
const SEED_CODES = Object.values(SEED_STAFF).map((staff) => staff.code);

/** เจ้าของชั่วคราวที่ชุดนี้สร้างเพื่อทดสอบการลดตำแหน่ง — ห้ามแตะเจ้าของใน seed */
const TEMP_OWNER_CODE = "S-OWN";
const Q7_TABLE_ID = "seed-q7-table-c1";

/** สาขาที่ชุดนี้สร้างผ่าน createBranch() — คนละสกุลกับเมนูเชน เพื่อให้หน้าเชนมีสองสกุลเงินจริงและเมนูเชนไม่มีราคาที่นี่ */
const SMOKE_BRANCH_CODE = "SMK";

/**
 * ลบสาขาทดสอบทั้งก้อน — ลำดับสำคัญ: ออร์เดอร์ → ใบเสร็จ → การรับเงิน → รอบโต๊ะ → สาขา
 * (Restrict ทั้งสาย · ที่เหลือ Cascade จาก Branch)
 */
async function dropSmokeBranch(tenantId: string) {
  const branch = await prisma.branch.findFirst({ where: { tenantId, code: SMOKE_BRANCH_CODE } });

  if (!branch) {
    return;
  }

  await prisma.order.deleteMany({ where: { branchId: branch.id } });
  await prisma.receipt.deleteMany({ where: { branchId: branch.id } });
  await prisma.payment.deleteMany({ where: { branchId: branch.id } });
  await prisma.serviceSession.deleteMany({ where: { branchId: branch.id } });
  await prisma.branch.delete({ where: { id: branch.id } });
}

/** ล้างรอบโต๊ะที่ชุดนี้เปิดที่ Q7 — ยังไม่มีออร์เดอร์/การรับเงิน จึงลบรอบได้ตรง ๆ */
async function resetQ7Table() {
  await prisma.serviceSession.deleteMany({ where: { salePointId: Q7_TABLE_ID } });
  await prisma.salePoint.update({ where: { id: Q7_TABLE_ID }, data: { status: "AVAILABLE" } });
}

/**
 * ล้างของที่รอบนี้สร้างให้พนักงาน seed — ของเก่าก่อน `startedAt` ไม่แตะ
 *
 * ⚠ ต้องเรียก **ทั้งก่อนและหลัง** รอบทดสอบ: เคสที่นับ "ผิดกี่ครั้ง" เทียบค่าสัมบูรณ์
 * (`failedCount === 1`) ตัวนับ PIN ผิดที่ค้างจากการกดเล่นในเบราว์เซอร์หรือรอบก่อน
 * จึงทำให้เคสนั้นแดงทั้งที่โค้ดถูก — ตระกูลเดียวกับยอดเงินนอกกะใน smoke:shift
 */
async function cleanupRun(tenantId: string, startedAt: Date) {
  await prisma.staffSession.deleteMany({
    where: { staffId: { in: SEED_IDS }, createdAt: { gte: startedAt } },
  });
  await prisma.auditLog.deleteMany({
    where: {
      staffId: { in: SEED_IDS },
      createdAt: { gte: startedAt },
      action: { in: ["staff.login", "staff.login_failed", "device.bind", "staff.switch_branch"] },
    },
  });
  await prisma.staffLoginThrottle.deleteMany({ where: { tenantId, staffCode: { in: SEED_CODES } } });
}

let passed = 0;
let failed = 0;

function check(label: string, ok: boolean, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
  if (ok) {
    passed += 1;
  } else {
    failed += 1;
  }
}

/** ลบเชนชั่วคราวทั้งก้อน — Cascade จาก Tenant ลงไปถึงสาขา/พนักงาน/session */
async function dropOtherChain() {
  await prisma.tenant.deleteMany({ where: { slug: OTHER_SLUG } });
}

async function main() {
  const startedAt = new Date();

  const hq = await seedHqBranch();
  const q7 = await prisma.branch.findFirstOrThrow({
    where: { code: SEED_SECOND_CODE, tenant: { slug: SEED_TENANT_SLUG } },
  });

  await dropOtherChain();
  await prisma.staff.deleteMany({ where: { code: TEMP_OWNER_CODE } });
  await resetQ7Table();
  await dropSmokeBranch(hq.tenantId);

  await cleanupRun(hq.tenantId, startedAt);

  try {
    console.log("── 1. ข้อมูลเชน ─────────────────────────────────────────────────\n");

    check("HQ กับ Q7 อยู่เชนเดียวกัน", hq.tenantId === q7.tenantId);
    check("seedHqBranch() คืนสาขา HQ", hq.code === "HQ", hq.code);

    const counters = await prisma.documentCounter.findMany({ where: { branchId: q7.id } });
    check(
      "Q7 มีตัวเดินเลขเอกสารครบทุกชุด",
      DOCUMENT_SERIES.every((series) => counters.some((row) => row.series === series)),
      counters.map((row) => row.series).join(","),
    );

    const owner = await prisma.staff.findUniqueOrThrow({ where: { id: "seed-staff-owner" } });
    check("พนักงาน seed มี tenantId ตรงกับสาขา", owner.tenantId === hq.tenantId);

    let duplicateRejected = false;
    try {
      await prisma.staff.create({
        data: {
          tenantId: q7.tenantId,
          branchId: q7.id,
          code: "001",
          name: "ซ้ำในเชน",
          role: "SERVER",
          pinHash: "x",
        },
      });
    } catch (error) {
      duplicateRejected = (error as { code?: string }).code === "P2002";
    }
    check("รหัสพนักงานซ้ำกับสาขาอื่นในเชนเดียวกัน = ฐานปฏิเสธ", duplicateRejected);

    const other = await prisma.tenant.create({ data: { slug: OTHER_SLUG, name: "Smoke chain X", menuCurrency: "VND" } });
    const otherBranch = await prisma.branch.create({
      data: { tenantId: other.id, code: "X1", name: "X1", currency: "VND", timezone: "Asia/Ho_Chi_Minh" },
    });
    const sameCodeOtherChain = await prisma.staff.create({
      data: {
        tenantId: other.id,
        branchId: otherBranch.id,
        code: "001",
        name: "รหัสเดียวกัน คนละเชน",
        role: "OWNER",
        pinHash: "x",
      },
    });
    check("รหัสพนักงานเดียวกันในเชนอื่น = ได้", sameCodeOtherChain.code === "001");

    console.log("\n── 2. ผูกเครื่องกับสาขา ──────────────────────────────────────────\n");

    const hqToken = createDeviceToken(hq);
    const hqDevice = await resolveDeviceToken(hqToken);
    check(
      "token เครื่องอ่านกลับเป็นสาขา HQ ได้",
      hqDevice?.branchId === hq.id && hqDevice.branchName === hq.name,
    );
    check("token ที่ถูกแก้ = ยังไม่ได้ตั้งเครื่อง", (await resolveDeviceToken(`${hqToken}x`)) === null);
    check("ไม่มี cookie = ยังไม่ได้ตั้งเครื่อง", (await resolveDeviceToken(undefined)) === null);

    const staffToken = createStaffToken({ jti: "x", sid: "x", bid: hq.id, exp: Date.now() + 60_000 });
    check(
      "token ของพนักงานใช้แทน token เครื่องไม่ได้ (กุญแจเดียวกัน)",
      (await resolveDeviceToken(staffToken)) === null,
    );

    const crossChain = signPayload({ typ: "device", bid: hq.id, tid: other.id, iat: Date.now() });
    check("token ที่เชนไม่ตรงกับสาขา = ใช้ไม่ได้", (await resolveDeviceToken(crossChain)) === null);

    const closedBranch = await prisma.branch.create({
      data: {
        tenantId: other.id,
        code: "X2",
        name: "X2",
        isActive: false,
        currency: "VND",
        timezone: "Asia/Ho_Chi_Minh",
      },
    });
    check(
      "สาขาที่ถูกปิด = เครื่องใช้ไม่ได้",
      (await resolveDeviceToken(createDeviceToken(closedBranch))) === null,
    );

    // กติกา 2026-11-07: รหัสเชน + รหัสพนักงาน + PIN ของตัวเอง → ผูกกับสาขาบ้านเสมอ (ไม่ถามรหัสสาขา)
    const setup = (staff: { code: string; pin: string }, slug = SEED_TENANT_SLUG) =>
      verifyDeviceSetup({ tenantSlug: slug, staffCode: staff.code, pin: staff.pin });

    const ownerSetup = await setup(SEED_STAFF.owner);
    check(
      "เจ้าของเชนตั้งเครื่อง = ได้สาขาบ้าน (HQ)",
      ownerSetup.ok && ownerSetup.branch.id === hq.id,
      ownerSetup.ok ? ownerSetup.branch.code : ownerSetup.errorKey,
    );
    const managerOwn = await setup(SEED_STAFF.managerQ7);
    check(
      "ผู้จัดการ Q7 ตั้งเครื่อง = ได้ Q7",
      managerOwn.ok && managerOwn.branch.id === q7.id,
      managerOwn.ok ? managerOwn.branch.code : managerOwn.errorKey,
    );
    const cashierHqSetup = await setup(SEED_STAFF.cashierHq);
    check(
      "แคชเชียร์ตั้งเครื่องเองได้ (ไม่ต้องใช้ผู้จัดการ) → สาขาบ้าน HQ",
      cashierHqSetup.ok && cashierHqSetup.branch.id === hq.id,
      cashierHqSetup.ok ? cashierHqSetup.branch.code : cashierHqSetup.errorKey,
    );
    const cashierQ7Setup = await setup(SEED_STAFF.cashierQ7);
    check(
      "แคชเชียร์ Q7 ตั้งเครื่อง = ได้ Q7 (ไม่ใช่ HQ)",
      cashierQ7Setup.ok && cashierQ7Setup.branch.id === q7.id,
    );
    const kitchenSetup = await setup(SEED_STAFF.kitchenHq);
    check("ครัวตั้งเครื่องได้ (เข้าจอไหนได้ตัดสินตอนล็อกอิน)", kitchenSetup.ok && kitchenSetup.branch.id === hq.id);
    check(
      "canBindDevice: ตำแหน่งอื่นผูกสาขาอื่นไม่ได้ · เจ้าของได้ทุกสาขา",
      !canBindDevice("CASHIER", hq.id, q7.id) &&
        !canBindDevice("MANAGER", q7.id, hq.id) &&
        canBindDevice("CASHIER", hq.id, hq.id) &&
        canBindDevice("OWNER", hq.id, q7.id),
    );

    const refusals = [
      await setup(SEED_STAFF.owner, "no-such-chain"),
      await setup({ code: "ไม่มีรหัสนี้", pin: "1234" }),
      await setup({ code: SEED_STAFF.owner.code, pin: "0000" }),
    ];
    check("รหัสเชนผิด = ไม่ได้", !refusals[0].ok);
    check("รหัสพนักงานไม่มีจริง = ไม่ได้", !refusals[1].ok);
    check("PIN ผิด = ไม่ได้", !refusals[2].ok);
    check(
      "ทุกกรณีที่ปฏิเสธใช้ข้อความเดียวกัน (ไม่บอกว่าข้อไหนผิด)",
      refusals.every((result) => !result.ok && result.errorKey === "error.device_setup_invalid"),
      refusals.map((result) => (result.ok ? "ok" : result.errorKey)).join(","),
    );

    const ownerThrottle = await prisma.staffLoginThrottle.findUnique({
      where: { tenantId_staffCode: { tenantId: hq.tenantId, staffCode: SEED_STAFF.owner.code } },
    });
    check(
      "PIN ผิดตอนตั้งเครื่องนับรวมกับตัวนับล็อกอิน",
      ownerThrottle?.failedCount === 1,
      String(ownerThrottle?.failedCount),
    );

    const empty = await verifyDeviceSetup({ tenantSlug: "", staffCode: "", pin: "" });
    check("ช่องว่าง = ข้อความให้กรอกให้ครบ", !empty.ok && empty.errorKey === "error.device_setup_fields_required");

    check(
      "ตั้งเครื่องสำเร็จเขียน AuditLog device.bind ในสาขาปลายทาง",
      (await prisma.auditLog.count({
        where: {
          action: "device.bind",
          branchId: q7.id,
          staffId: SEED_STAFF.managerQ7.id,
          createdAt: { gte: startedAt },
        },
      })) > 0,
    );

    await clearLoginThrottle(hq.tenantId, SEED_STAFF.owner.code);

    console.log("\n── 3. ล็อกอินค้นเฉพาะสาขาของเครื่อง ─────────────────────────────\n");

    const q7Device = (await resolveDeviceToken(createDeviceToken(q7)))!;

    const wrongBranch = await authenticateStaff(
      hqDevice!,
      SEED_STAFF.cashierQ7.code,
      SEED_STAFF.cashierQ7.pin,
      "pos",
    );
    check(
      "แคชเชียร์ของ Q7 ที่เครื่อง HQ = ข้อความเดียวกับ PIN ผิด",
      !wrongBranch.ok && wrongBranch.errorKey === "error.bad_pin",
      wrongBranch.ok ? "ผ่าน ซึ่งไม่ควรผ่าน" : wrongBranch.errorKey,
    );
    const wrongBranchThrottle = await prisma.staffLoginThrottle.findUnique({
      where: { tenantId_staffCode: { tenantId: hq.tenantId, staffCode: SEED_STAFF.cashierQ7.code } },
    });
    check("ล็อกอินผิดสาขานับเป็นครั้งที่ผิด", wrongBranchThrottle?.failedCount === 1);

    const failedLog = await prisma.auditLog.findFirst({
      where: { action: "staff.login_failed", staffId: SEED_STAFF.cashierQ7.id, createdAt: { gte: startedAt } },
    });
    check(
      "log ของครั้งที่ผิดสาขาอยู่ในสาขาของเครื่อง และบอกเหตุผล",
      failedLog?.branchId === hq.id &&
        (failedLog.metadata as { reason?: string } | null)?.reason === "other_branch",
    );

    const ownerAtQ7 = await authenticateStaff(q7Device, SEED_STAFF.owner.code, SEED_STAFF.owner.pin, "admin");
    check(
      "เจ้าของเชนล็อกอินที่เครื่อง Q7 ได้ session ของ Q7",
      ownerAtQ7.ok && ownerAtQ7.session.branchId === q7.id,
      ownerAtQ7.ok ? ownerAtQ7.session.branchId : ownerAtQ7.errorKey,
    );
    const managerAtQ7 = await authenticateStaff(
      q7Device,
      SEED_STAFF.managerQ7.code,
      SEED_STAFF.managerQ7.pin,
      "pos",
    );
    check("ผู้จัดการ Q7 ล็อกอินที่เครื่อง Q7 ได้", managerAtQ7.ok && managerAtQ7.session.branchId === q7.id);

    const otherStaff = await prisma.staff.create({
      data: {
        tenantId: other.id,
        branchId: otherBranch.id,
        code: "777",
        name: "คนละเชน",
        role: "OWNER",
        pinHash: hashPin("7777"),
      },
    });
    const foreign = await authenticateStaff(hqDevice!, otherStaff.code, "7777", "pos");
    check("เจ้าของเชนอื่นล็อกอินที่เครื่องของเชนนี้ไม่ได้", !foreign.ok && foreign.errorKey === "error.bad_pin");

    for (let i = 0; i < MAX_FAILED_ATTEMPTS; i++) {
      await recordFailedLogin(hq.tenantId, SEED_STAFF.managerQ7.code);
    }
    const lockedLogin = await authenticateStaff(
      q7Device,
      SEED_STAFF.managerQ7.code,
      SEED_STAFF.managerQ7.pin,
      "pos",
    );
    check(
      "ถูกล็อกแล้ว PIN ถูกก็เข้าไม่ได้",
      !lockedLogin.ok && lockedLogin.errorKey.startsWith("error.locked_out."),
      lockedLogin.ok ? "" : lockedLogin.errorKey,
    );
    const lockedSetup = await setup(SEED_STAFF.managerQ7);
    check(
      "ตัวนับเดียวกันกันการตั้งเครื่องด้วย",
      !lockedSetup.ok && lockedSetup.errorKey.startsWith("error.locked_out."),
    );
    await clearLoginThrottle(hq.tenantId, SEED_STAFF.managerQ7.code);

    console.log("\n── 4. สาขาที่ session ทำงานอยู่ ──────────────────────────────────\n");

    const forged = await createStaffSession({ staffId: SEED_STAFF.managerQ7.id, branchId: hq.id, screen: "admin" });
    check(
      "session ของผู้จัดการ Q7 ที่ชี้ไปสาขา HQ = ใช้ไม่ได้",
      (await loadActiveStaffSession(forged.id, "admin")) === null,
    );

    const ownerSessionQ7 = await createStaffSession({ staffId: SEED_STAFF.owner.id, branchId: q7.id, screen: "admin" });
    const ownerLoaded = await loadActiveStaffSession(ownerSessionQ7.id, "admin");
    check("session ของเจ้าของเชนที่ Q7 ใช้ได้", ownerLoaded !== null);

    const acting = ownerLoaded ? toActingStaff(ownerLoaded) : null;
    check(
      "toActingStaff() คืนสาขาของ session ไม่ใช่สาขาบ้าน",
      acting?.branchId === q7.id && acting.branch.id === q7.id,
      acting?.branchId ?? "null",
    );

    const crossTenant = await createStaffSession({
      staffId: SEED_STAFF.owner.id,
      branchId: otherBranch.id,
      screen: "admin",
    });
    check(
      "session ของเจ้าของเชนนี้ที่สาขาของเชนอื่น = ใช้ไม่ได้",
      (await loadActiveStaffSession(crossTenant.id, "admin")) === null,
    );

    const tempOwner = await prisma.staff.create({
      data: {
        tenantId: hq.tenantId,
        branchId: hq.id,
        code: TEMP_OWNER_CODE,
        name: "เจ้าของชั่วคราว",
        role: "OWNER",
        pinHash: hashPin("9999"),
      },
    });
    const tempAtQ7 = await createStaffSession({ staffId: tempOwner.id, branchId: q7.id, screen: "admin" });
    const tempAtHq = await createStaffSession({ staffId: tempOwner.id, branchId: hq.id, screen: "admin" });
    check("ก่อนลดตำแหน่ง: session ของเจ้าของที่ Q7 ใช้ได้", (await loadActiveStaffSession(tempAtQ7.id, "admin")) !== null);

    await prisma.staff.update({ where: { id: tempOwner.id }, data: { role: "MANAGER" } });
    check(
      "ลดตำแหน่งเจ้าของ → session ที่สาขาอื่นใช้ไม่ได้ทันที",
      (await loadActiveStaffSession(tempAtQ7.id, "admin")) === null,
    );
    check("session ที่สาขาบ้านยังใช้ได้", (await loadActiveStaffSession(tempAtHq.id, "admin")) !== null);

    const closedStaff = await prisma.staff.create({
      data: {
        tenantId: other.id,
        branchId: closedBranch.id,
        code: "X2-1",
        name: "คนของสาขาที่ปิด",
        role: "MANAGER",
        pinHash: hashPin("9999"),
      },
    });
    const closedSession = await createStaffSession({ staffId: closedStaff.id, branchId: closedBranch.id, screen: "pos" });
    check("สาขาถูกปิด = session ของสาขานั้นใช้ไม่ได้", (await loadActiveStaffSession(closedSession.id, "pos")) === null);

    if (acting) {
      await openTableByStaff(acting, Q7_TABLE_ID, 2);
    }
    const q7Session = await prisma.serviceSession.findFirst({ where: { salePointId: Q7_TABLE_ID, status: "OPEN" } });
    check(
      "เจ้าของที่ทำงานอยู่ Q7 เปิดโต๊ะ → รอบโต๊ะลงบัญชี Q7",
      q7Session?.branchId === q7.id,
      q7Session?.branchId ?? "ไม่มีรอบ",
    );

    check(
      "isStaffScreen รับเฉพาะชื่อจอที่รู้จัก",
      isStaffScreen("admin") && isStaffScreen("pos") && !isStaffScreen("root") && !isStaffScreen("") && !isStaffScreen(null),
    );

    console.log("\n── 5. ข้อมูลเชนแก้ได้เฉพาะเจ้าของ ─────────────────────────────────\n");

    check("เจ้าของแก้ข้อมูลเชนได้", canEditChainInfo("OWNER"));
    check("ผู้จัดการแก้ข้อมูลเชนไม่ได้", !canEditChainInfo("MANAGER"));

    const tenantBefore = await prisma.tenant.findUniqueOrThrow({ where: { id: hq.tenantId } });
    const q7Before = await prisma.branch.findUniqueOrThrow({ where: { id: q7.id } });
    const managerActor = (await prisma.staff.findUniqueOrThrow({
      where: { id: SEED_STAFF.managerQ7.id },
      include: { branch: true },
    })) as CurrentStaff;

    // ค่าที่ฟอร์มของผู้จัดการส่งมาจริง — ช่องชื่อเชน/เลขผู้เสียภาษีเป็น readOnly จึงส่งค่าปัจจุบัน
    const baseInfo = {
      tenantName: tenantBefore.name,
      taxId: tenantBefore.taxId ?? "",
      branchName: q7Before.name,
      addressLine: q7Before.addressLine ?? "",
      phone: q7Before.phone ?? "",
      receiptFooter: q7Before.receiptFooter ?? "",
    };

    try {
      const renameChain = await updateBusinessInfo(managerActor, { ...baseInfo, tenantName: "เชนที่ผู้จัดการตั้งเอง" });
      check(
        "ผู้จัดการเปลี่ยนชื่อเชนไม่ได้",
        !renameChain.ok && renameChain.errorKey === "error.cannot_edit_chain_info",
        renameChain.ok ? "เปลี่ยนได้ ซึ่งไม่ควรได้" : renameChain.errorKey,
      );

      const retax = await updateBusinessInfo(managerActor, { ...baseInfo, taxId: "0319999999" });
      check(
        "ผู้จัดการเปลี่ยนเลขผู้เสียภาษีไม่ได้",
        !retax.ok && retax.errorKey === "error.cannot_edit_chain_info",
        retax.ok ? "" : retax.errorKey,
      );

      const ownAddress = await updateBusinessInfo(managerActor, { ...baseInfo, addressLine: "Địa chỉ thử Q7" });
      check("ผู้จัดการแก้ที่อยู่สาขาตัวเองได้", ownAddress.ok, ownAddress.ok ? "" : ownAddress.errorKey);
      check(
        "การแก้ของผู้จัดการไม่แตะชื่อเชน",
        (await prisma.tenant.findUniqueOrThrow({ where: { id: hq.tenantId } })).name === tenantBefore.name,
      );

      if (acting) {
        const ownerRename = await updateBusinessInfo(acting, {
          ...baseInfo,
          tenantName: `${tenantBefore.name} (thử)`,
        });
        check("เจ้าของเชนเปลี่ยนชื่อเชนได้ขณะทำงานอยู่ Q7", ownerRename.ok, ownerRename.ok ? "" : ownerRename.errorKey);
      }
    } finally {
      await prisma.tenant.update({
        where: { id: hq.tenantId },
        data: { name: tenantBefore.name, taxId: tenantBefore.taxId },
      });
      await prisma.branch.update({ where: { id: q7.id }, data: { addressLine: q7Before.addressLine } });
      await prisma.auditLog.deleteMany({
        where: { action: "settings.business_update", entityId: q7.id, createdAt: { gte: startedAt } },
      });
    }

    const ownersAtQ7 = await listChainOwnersOutsideBranch(q7.tenantId, q7.id);
    check("หน้าพนักงานของ Q7 เห็นเจ้าของเชนที่อยู่สาขาอื่น", ownersAtQ7.some((row) => row.id === SEED_STAFF.owner.id));
    check("รายชื่อเจ้าของเชนไม่คืนรหัสพนักงาน", ownersAtQ7.every((row) => !("code" in row)));
    const ownersAtHq = await listChainOwnersOutsideBranch(hq.tenantId, hq.id);
    check(
      "หน้าพนักงานของ HQ ไม่ซ้ำเจ้าของที่อยู่ในรายชื่อ HQ อยู่แล้ว",
      ownersAtHq.every((row) => row.id !== SEED_STAFF.owner.id),
    );

    console.log("\n── 6. เพิ่มสาขา ──────────────────────────────────────────────────\n");

    check("เจ้าของจัดการเชนได้", canManageChain("OWNER"));
    check("ผู้จัดการจัดการเชนไม่ได้", !canManageChain("MANAGER"));

    const ownerHqRow = await prisma.staff.findUniqueOrThrow({
      where: { id: SEED_STAFF.owner.id },
      include: { branch: true },
    });
    const ownerAtHq = ownerHqRow as CurrentStaff;

    const { menuCurrency } = await prisma.tenant.findUniqueOrThrow({
      where: { id: hq.tenantId },
      select: { menuCurrency: true },
    });
    const smkCurrency = menuCurrency === "LAK" ? "VND" : "LAK";
    const validInput = { name: "Chi nhánh thử", code: "smk", currency: smkCurrency, timezone: "Asia/Vientiane" };
    const byManager = await createBranch(managerActor, validInput);
    check("ผู้จัดการเพิ่มสาขาไม่ได้", !byManager.ok && byManager.errorKey === "error.cannot_manage_chain");

    const badCode = await createBranch(ownerAtHq, { ...validInput, code: "a b!" });
    check("รหัสสาขามีอักขระแปลก = ปฏิเสธ", !badCode.ok && badCode.errorKey === "error.branch_code_invalid");
    const dupCode = await createBranch(ownerAtHq, { ...validInput, code: "HQ" });
    check("รหัสสาขาซ้ำในเชน = ปฏิเสธ", !dupCode.ok && dupCode.errorKey === "error.branch_code_duplicate");
    const badZone = await createBranch(ownerAtHq, { ...validInput, timezone: "Mars/Olympus" });
    check("timezone ที่ไม่มีจริง = ปฏิเสธ", !badZone.ok && badZone.errorKey === "error.timezone_unknown");
    const badCurrency = await createBranch(ownerAtHq, { ...validInput, currency: "USD" });
    check("สกุลเงินที่ระบบไม่รู้จัก = ปฏิเสธ", !badCurrency.ok && badCurrency.errorKey === "error.currency_unknown");

    const created = await createBranch(ownerAtHq, validInput);
    check("เจ้าของเพิ่มสาขาได้ (รหัสตัวเล็กถูกทำเป็นตัวใหญ่)", created.ok, created.ok ? "" : created.errorKey);

    const smk = await prisma.branch.findFirstOrThrow({
      where: { tenantId: hq.tenantId, code: SMOKE_BRANCH_CODE },
      include: { documentCounters: true },
    });
    check(
      "สาขาใหม่มีตัวเดินเลขเอกสารครบทุกชุดตั้งแต่วินาทีแรก",
      DOCUMENT_SERIES.every((series) => smk.documentCounters.some((row) => row.series === series)),
    );
    check(
      "อัตราภาษี/ค่าบริการคัดลอกจากสาขาที่กำลังทำงาน",
      smk.vatRateBp === hq.vatRateBp &&
        smk.serviceChargeBp === hq.serviceChargeBp &&
        smk.pricesIncludeVat === hq.pricesIncludeVat &&
        smk.staffMealDiscountBp === hq.staffMealDiscountBp,
    );
    check(
      "เพิ่มสาขาเขียน AuditLog branch.create ในสาขาใหม่",
      (await prisma.auditLog.count({ where: { action: "branch.create", branchId: smk.id } })) === 1,
    );

    const overviewRefused = await getChainOverview(managerActor);
    check("ผู้จัดการเปิดหน้าเชนไม่ได้", !overviewRefused.ok);

    const overview = await getChainOverview(ownerAtHq);
    const smkRow = overview.ok ? overview.data.branches.find((row) => row.id === smk.id) : undefined;
    check(
      "หน้าเชนเห็นสาขาใหม่ พร้อมจำนวนเมนู/โต๊ะ/พนักงานตามจริง",
      smkRow !== undefined && smkRow.menuItemCount === 0 && smkRow.tableCount === 0 && smkRow.staffCount === 0,
    );
    check(
      "ป้าย 'กำลังดู' อยู่ที่สาขาของ session เท่านั้น",
      overview.ok && overview.data.branches.filter((row) => row.isCurrent).map((row) => row.id).join() === hq.id,
    );

    console.log("\n── 7. รับเงินเต็มเส้นทางที่สาขาใหม่ ─────────────────────────────\n");

    const smkTable = await prisma.salePoint.create({
      data: { branchId: smk.id, name: "T1", tableCode: `smk-${Date.now()}`, kind: "DINE_IN" },
    });
    // เมนูของร้านใหม่เอง (branchId = ร้าน) — ไม่แตะเมนูเชนของ seed
    const smkCategory = await prisma.menuCategory.create({
      data: { tenantId: smk.tenantId, branchId: smk.id, name: "Thử" },
    });
    const smkItem = await prisma.menuItem.create({
      data: { tenantId: smk.tenantId, branchId: smk.id, categoryId: smkCategory.id, name: "Nước suối", basePrice: 10_000 },
    });

    const smkSession = await openOrJoinServiceSession({ tableId: smkTable.id, branchId: smk.id, pax: 1 });
    await addToCart({
      serviceSessionId: smkSession.id,
      branchId: smk.id,
      tableId: smkTable.id,
      timezone: smk.timezone,
      note: null,
      menuItemId: smkItem.id,
      quantity: 1,
      modifierIds: [],
    });
    await placeOrder(smkSession.id);

    const smkBill = (await getTableBill(smk.id, smkTable.id))!.bill;
    const ownerAtSmk = { ...ownerHqRow, branchId: smk.id, branch: smk } as CurrentStaff;
    const smkPaid = await takePayment(ownerAtSmk, smkTable.id, {
      method: "CASH",
      receivedAmount: smkBill.grandTotal,
      expectedTotal: smkBill.grandTotal,
    });
    check("รับเงินที่สาขาใหม่ได้", smkPaid.ok, smkPaid.ok ? "" : smkPaid.errorKey);

    const smkReceipt = await prisma.receipt.findFirst({ where: { branchId: smk.id } });
    check(
      "ใบเสร็จใบแรกของสาขาใหม่เลข SMK-00000001",
      smkReceipt?.number === "SMK-00000001",
      smkReceipt?.number ?? "ไม่มีใบเสร็จ",
    );

    const overviewAfter = await getChainOverview(ownerAtHq);
    if (overviewAfter.ok) {
      const currencies = new Set(overviewAfter.data.branches.map((row) => row.currency));
      check(
        "ยอดรวมหนึ่งบรรทัดต่อสกุลเงิน ไม่บวกข้ามสกุล",
        overviewAfter.data.totalsByCurrency.length === currencies.size,
        overviewAfter.data.totalsByCurrency.map((row) => row.currency).join(","),
      );
      check(
        "ยอดรวมของแต่ละสกุล = ผลบวกของสาขาในสกุลนั้น",
        overviewAfter.data.totalsByCurrency.every(
          (total) =>
            total.salesTotal ===
            overviewAfter.data.branches
              .filter((row) => row.currency === total.currency)
              .reduce((sum, row) => sum + row.salesTotal, 0),
        ),
      );
      check(
        "ยอดวันนี้ของสาขาใหม่ = เงินที่เพิ่งรับ",
        overviewAfter.data.branches.find((row) => row.id === smk.id)?.salesTotal === smkBill.grandTotal,
      );
    } else {
      check("หน้าเชนเปิดได้หลังรับเงิน", false, overviewAfter.errorKey);
    }

    console.log("\n── 8. สลับสาขา ───────────────────────────────────────────────────\n");

    const hqAdminSession = await createStaffSession({ staffId: SEED_STAFF.owner.id, branchId: hq.id, screen: "admin" });

    const switchByManager = await switchActingBranch(managerActor, hqAdminSession.id, hq.id, null);
    check("ผู้จัดการสลับสาขาไม่ได้", !switchByManager.ok && switchByManager.errorKey === "error.cannot_manage_chain");

    const switchForeign = await switchActingBranch(ownerAtHq, hqAdminSession.id, otherBranch.id, null);
    check("สลับไปสาขาของเชนอื่นไม่ได้", !switchForeign.ok && switchForeign.errorKey === "error.branch_not_found");

    const switchSame = await switchActingBranch(ownerAtHq, hqAdminSession.id, hq.id, null);
    check("สลับไปสาขาที่อยู่แล้ว = ปฏิเสธ", !switchSame.ok && switchSame.errorKey === "error.branch_already_current");

    const switched = await switchActingBranch(ownerAtHq, hqAdminSession.id, q7.id, null);
    check(
      "เจ้าของสลับไป Q7 ได้ session ใบใหม่ของ Q7",
      switched.ok && switched.session.branchId === q7.id && switched.session.screen === "ADMIN",
      switched.ok ? switched.session.branchId : switched.errorKey,
    );
    const oldSession = await prisma.staffSession.findUniqueOrThrow({ where: { id: hqAdminSession.id } });
    check("ใบเดิมถูกปิดด้วยเหตุผล switch_branch", oldSession.revokedAt !== null && oldSession.revokedReason === "switch_branch");
    check(
      "สลับสาขาเขียน AuditLog ในสาขาปลายทาง",
      (await prisma.auditLog.count({
        where: { action: "staff.switch_branch", branchId: q7.id, staffId: SEED_STAFF.owner.id, createdAt: { gte: startedAt } },
      })) === 1,
    );
  } finally {
    await dropSmokeBranch(hq.tenantId);
    await prisma.staff.deleteMany({ where: { code: TEMP_OWNER_CODE } });
    await resetQ7Table();
    await cleanupRun(hq.tenantId, startedAt);
    await dropOtherChain();
  }

  console.log(`\nรวม ${passed + failed} เคส — PASS ${passed} · FAIL ${failed}`);
}

main()
  .catch((error) => {
    console.error(error);
    failed += 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
    process.exit(failed > 0 ? 1 : 0);
  });
