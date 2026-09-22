import "dotenv/config";

import { DOCUMENT_SERIES } from "@/lib/receipt";
import { prisma } from "@/lib/server/db";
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
import { createStaffToken } from "@/lib/server/staff-session";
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
};
const SEED_IDS = Object.values(SEED_STAFF).map((staff) => staff.id);
const SEED_CODES = Object.values(SEED_STAFF).map((staff) => staff.code);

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
      action: { in: ["staff.login", "staff.login_failed", "device.bind"] },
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

  await dropOtherChain();

  const hq = await seedHqBranch();
  const q7 = await prisma.branch.findFirstOrThrow({
    where: { code: SEED_SECOND_CODE, tenant: { slug: SEED_TENANT_SLUG } },
  });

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

    const other = await prisma.tenant.create({ data: { slug: OTHER_SLUG, name: "Smoke chain X" } });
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

    const setup = (staff: { code: string; pin: string }, branchCode: string, slug = SEED_TENANT_SLUG) =>
      verifyDeviceSetup({ tenantSlug: slug, branchCode, staffCode: staff.code, pin: staff.pin });

    const ownerQ7 = await setup(SEED_STAFF.owner, "Q7");
    check(
      "เจ้าของเชนตั้งเครื่องให้ Q7 ได้",
      ownerQ7.ok && ownerQ7.branch.id === q7.id,
      ownerQ7.ok ? "" : ownerQ7.errorKey,
    );
    const ownerHq = await setup(SEED_STAFF.owner, "hq");
    check("เจ้าของเชนตั้งเครื่องให้ HQ ได้ (รหัสสาขาตัวเล็กก็ได้)", ownerHq.ok && ownerHq.branch.id === hq.id);
    const managerOwn = await setup(SEED_STAFF.managerQ7, "Q7");
    check("ผู้จัดการตั้งเครื่องให้สาขาตัวเองได้", managerOwn.ok, managerOwn.ok ? "" : managerOwn.errorKey);

    const refusals = [
      await setup(SEED_STAFF.managerQ7, "HQ"),
      await setup(SEED_STAFF.cashierHq, "HQ"),
      await setup(SEED_STAFF.owner, "HQ", "no-such-chain"),
      await setup(SEED_STAFF.owner, "ZZ"),
      await setup({ code: SEED_STAFF.owner.code, pin: "0000" }, "HQ"),
    ];
    check("ผู้จัดการตั้งเครื่องให้สาขาอื่นไม่ได้", !refusals[0].ok);
    check("แคชเชียร์ตั้งเครื่องไม่ได้", !refusals[1].ok);
    check("รหัสเชนผิด = ไม่ได้", !refusals[2].ok);
    check("รหัสสาขาผิด = ไม่ได้", !refusals[3].ok);
    check("PIN ผิด = ไม่ได้", !refusals[4].ok);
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

    const empty = await verifyDeviceSetup({ tenantSlug: "", branchCode: "", staffCode: "", pin: "" });
    check("ช่องว่าง = ข้อความให้กรอกให้ครบ", !empty.ok && empty.errorKey === "error.device_setup_fields_required");

    check(
      "ตั้งเครื่องสำเร็จเขียน AuditLog device.bind ในสาขาปลายทาง",
      (await prisma.auditLog.count({
        where: {
          action: "device.bind",
          branchId: q7.id,
          staffId: SEED_STAFF.owner.id,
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
    const lockedSetup = await setup(SEED_STAFF.managerQ7, "Q7");
    check(
      "ตัวนับเดียวกันกันการตั้งเครื่องด้วย",
      !lockedSetup.ok && lockedSetup.errorKey.startsWith("error.locked_out."),
    );
    await clearLoginThrottle(hq.tenantId, SEED_STAFF.managerQ7.code);
  } finally {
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
