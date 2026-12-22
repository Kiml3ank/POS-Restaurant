import "dotenv/config";

import { applyRate, calculateBill } from "@/lib/bill";
import { branchClock, minuteFromTime, timeFromMinute, weekdayBit } from "@/lib/branch-clock";
import { branchDayKey } from "@/lib/branch-day";
import { DOCUMENT_SERIES } from "@/lib/receipt";
import { lineTotalOf } from "@/lib/money";
import { bpToPercentText, percentToBp } from "@/lib/percent";
import { isPromotionLive, pickPromotion, promotionStatus, promotionUnitDiscount, type PromotionRule } from "@/lib/promotion";
import { getSessionBill } from "@/lib/server/billing";
import { addToCart, getCart, placeOrder, setCartLineQuantity } from "@/lib/server/cart";
import { prisma } from "@/lib/server/db";
import { getCustomerMenu, getCustomerMenuItem } from "@/lib/server/menu";
import { resolveBranchMenuItem } from "@/lib/server/menu-resolve";
import { getPayment, takePayment } from "@/lib/server/payment";
import {
  createPromotion,
  deletePromotion,
  getPromotionForEdit,
  listPromotions,
  setPromotionActive,
  updatePromotion,
  type PromotionInput,
} from "@/lib/server/promotion-admin";
import { nextPromotionChangeAt } from "@/lib/server/promotions";
import { getSalesReport } from "@/lib/server/reports";
import { openOrJoinServiceSession } from "@/lib/server/service-session";
import { staffMealDiscountAmount } from "@/lib/server/staff-meal";
import type { CurrentStaff } from "@/lib/server/staff-session";
import { stopRealtime } from "@/lib/server/realtime";

/**
 * Smoke test ของโปรโมชันอัตโนมัติ (spec 2026-09-29-plan-promotions-design.md §9)
 * เชนทดสอบของตัวเอง `smk-promo` (ไม่แตะเชน sen-vang) · ล้างทิ้งทั้งก่อนและหลัง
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

/** เวลา ISO ตาม offset ที่ระบุ — มีเคสพิสูจน์ในหัวข้อ A ก่อนใช้ (กฎ scripts/CLAUDE.md) */
function at(day: string, hhmm: string, offset: string): Date {
  return new Date(`${day}T${hhmm}:00${offset}`);
}

function rule(over: Partial<PromotionRule> = {}): PromotionRule {
  return {
    id: "r1",
    kind: "PERCENT",
    value: 2_000,
    startDay: "2026-01-01",
    endDay: null,
    weekdays: 127,
    startMinute: 14 * 60,
    endMinute: 17 * 60,
    isActive: true,
    createdAt: new Date("2026-01-01T00:00:00Z"),
    ...over,
  };
}

function sectionA() {
  console.log("\n── A. นาฬิกาของร้านและช่วงเวลา ──────────────────────────────────\n");
  const HCM = "Asia/Ho_Chi_Minh";
  const TYO = "Asia/Tokyo";
  // 2026-01-15 เป็นวันพฤหัสบดี
  const c1659 = branchClock(HCM, at("2026-01-15", "16:59", "+07:00"));
  check("เวลาที่สร้าง: 16:59 +07 = 09:59Z", at("2026-01-15", "16:59", "+07:00").toISOString() === "2026-01-15T09:59:00.000Z");
  check(
    "branchClock.dayKey ตรงกับ branchDayKey",
    c1659.dayKey.replaceAll("-", "") === branchDayKey(HCM, at("2026-01-15", "16:59", "+07:00")),
  );
  check("branchClock.minute 16:59 = 1019", c1659.minute === 1019);
  check("branchClock วันพฤหัส = bit ของ thu", c1659.weekdayBit === weekdayBit("thu"));
  const tokyoLate = branchClock(TYO, at("2026-01-15", "23:30", "+07:00"));
  check("instant เดียวกันที่โตเกียวเป็นวันถัดไป 01:30", tokyoLate.dayKey === "2026-01-16" && tokyoLate.minute === 90);
  check("เที่ยงคืนพอดี = นาที 0 (ไม่ใช่ 24:00)", branchClock(HCM, at("2026-01-16", "00:00", "+07:00")).minute === 0);
  check("16:59 อยู่ในช่วง 14–17", isPromotionLive(rule(), c1659));
  check("17:00 ไม่อยู่ (endMinute ไม่รวม)", !isPromotionLive(rule(), branchClock(HCM, at("2026-01-15", "17:00", "+07:00"))));
  check("13:59 ไม่อยู่", !isPromotionLive(rule(), branchClock(HCM, at("2026-01-15", "13:59", "+07:00"))));
  check("14:00 อยู่", isPromotionLive(rule(), branchClock(HCM, at("2026-01-15", "14:00", "+07:00"))));
  check(
    "ไม่มีเวลา = ทั้งวัน",
    isPromotionLive(rule({ startMinute: null, endMinute: null }), branchClock(HCM, at("2026-01-15", "03:00", "+07:00"))),
  );
  check("วันที่ไม่ได้เลือก (เฉพาะจันทร์) ไม่อยู่", !isPromotionLive(rule({ weekdays: weekdayBit("mon") }), c1659));
  check("ก่อน startDay ไม่อยู่", !isPromotionLive(rule({ startDay: "2026-01-16" }), c1659));
  check("endDay รวมวันสุดท้าย", isPromotionLive(rule({ endDay: "2026-01-15" }), c1659));
  check("หลัง endDay ไม่อยู่", !isPromotionLive(rule({ endDay: "2026-01-14" }), c1659));
  check("isActive=false ไม่อยู่", !isPromotionLive(rule({ isActive: false }), c1659));
  check("สถานะ live", promotionStatus(rule(), c1659) === "live");
  check(
    "สถานะ upcoming (นอกเวลาแต่ยังไม่หมดอายุ)",
    promotionStatus(rule(), branchClock(HCM, at("2026-01-15", "18:00", "+07:00"))) === "upcoming",
  );
  check("สถานะ ended", promotionStatus(rule({ endDay: "2026-01-14" }), c1659) === "ended");
  check("สถานะ off มาก่อนทุกอย่าง", promotionStatus(rule({ isActive: false, endDay: "2026-01-14" }), c1659) === "off");
  check("minuteFromTime('14:30') = 870", minuteFromTime("14:30") === 870);
  check("minuteFromTime('') = null", minuteFromTime("") === null);
  check("minuteFromTime('25:00') = NaN", Number.isNaN(minuteFromTime("25:00")));
  check("timeFromMinute(870) = '14:30'", timeFromMinute(870) === "14:30");
  check("ส่วนลด % ปัดครึ่งขึ้น", promotionUnitDiscount({ kind: "PERCENT", value: 2_000 }, 29_000) === 5_800);
  check("ส่วนลดจำนวนเงินไม่เกินราคา", promotionUnitDiscount({ kind: "AMOUNT", value: 9_000 }, 5_000) === 5_000);
  const best = pickPromotion(
    [rule({ id: "a", value: 1_000 }), rule({ id: "b", kind: "AMOUNT", value: 7_000 }), rule({ id: "c", value: 2_000 })],
    29_000,
  );
  check("หลายโปร = ลดมากสุด (AMOUNT 7.000 > 20% = 5.800)", best?.promotion.id === "b" && best.unitDiscount === 7_000);
  const tie = pickPromotion(
    [
      rule({ id: "late", value: 2_000, createdAt: new Date("2026-02-01T00:00:00Z") }),
      rule({ id: "early", value: 2_000, createdAt: new Date("2026-01-01T00:00:00Z") }),
    ],
    29_000,
  );
  check("ลดเท่ากัน = สร้างก่อน", tie?.promotion.id === "early");
  check("ราคา 0 = ไม่มีโปร", pickPromotion([rule()], 0) === null);
}

// ─────────────────────────────────────────────────────────────────────────────
// ข้อมูลทดสอบ: เชน smk-promo (VND) · ร้าน VN (โฮจิมินห์) · JP (โตเกียว · VND) · TH (THB) + เชนอื่นหนึ่งร้าน
// ─────────────────────────────────────────────────────────────────────────────

const SLUG = "smk-promo";
const OTHER_SLUG = "smk-promo-other";

async function cleanup() {
  const tenants = await prisma.tenant.findMany({ where: { slug: { in: [SLUG, OTHER_SLUG] } }, select: { id: true } });
  const tenantIds = tenants.map((tenant) => tenant.id);
  const branchIds = (await prisma.branch.findMany({ where: { tenantId: { in: tenantIds } }, select: { id: true } })).map(
    (branch) => branch.id,
  );
  // ลำดับตาม FK: ออร์เดอร์ → ใบเสร็จ → การรับเงิน → รอบ (scripts/CLAUDE.md)
  await prisma.order.deleteMany({ where: { branchId: { in: branchIds } } });
  await prisma.receipt.deleteMany({ where: { branchId: { in: branchIds } } });
  await prisma.payment.deleteMany({ where: { branchId: { in: branchIds } } });
  await prisma.serviceSession.deleteMany({ where: { branchId: { in: branchIds } } });
  await prisma.auditLog.deleteMany({ where: { branchId: { in: branchIds } } });
  await prisma.promotion.deleteMany({ where: { tenantId: { in: tenantIds } } });
  await prisma.staffSession.deleteMany({ where: { branchId: { in: branchIds } } });
  await prisma.staff.deleteMany({ where: { tenantId: { in: tenantIds } } });
  await prisma.menuItem.deleteMany({ where: { tenantId: { in: tenantIds } } });
  await prisma.modifierGroup.deleteMany({ where: { tenantId: { in: tenantIds } } });
  await prisma.menuCategory.deleteMany({ where: { tenantId: { in: tenantIds } } });
  await prisma.tenant.deleteMany({ where: { id: { in: tenantIds } } });
}

async function seedFixture() {
  const tenant = await prisma.tenant.create({ data: { slug: SLUG, name: "Smoke promo", menuCurrency: "VND" } });
  const other = await prisma.tenant.create({ data: { slug: OTHER_SLUG, name: "Other chain", menuCurrency: "VND" } });
  const mk = (code: string, currency: "VND" | "THB", timezone: string, tenantId = tenant.id) =>
    prisma.branch.create({
      data: {
        tenantId,
        code,
        name: code,
        currency,
        timezone,
        // อัตราเดียวกับสาขา dev (VAT 8% บวกเพิ่ม · เซอร์วิสชาร์จ 5%) — ยอดคาดหวังยังคิดจาก calculateBill() ไม่เขียนเอง
        serviceChargeBp: 500,
        vatRateBp: 800,
        pricesIncludeVat: false,
        stations: { create: { code: "HOT", name: "Hot" } },
        // รับเงินครั้งแรกต้องมีแถว counter ทุกชุด (ท่าเดียวกับ createBranch())
        documentCounters: { create: DOCUMENT_SERIES.map((series) => ({ series })) },
      },
    });
  const vn = await mk("SMK-PROMO-VN", "VND", "Asia/Ho_Chi_Minh");
  const jp = await mk("SMK-PROMO-JP", "VND", "Asia/Tokyo");
  const th = await mk("SMK-PROMO-TH", "THB", "Asia/Ho_Chi_Minh");
  const foreignBranch = await mk("SMK-PROMO-X", "VND", "Asia/Ho_Chi_Minh", other.id);
  const drinks = await prisma.menuCategory.create({ data: { tenantId: tenant.id, name: "Drinks" } });
  const food = await prisma.menuCategory.create({ data: { tenantId: tenant.id, name: "Food" } });
  const topping = await prisma.modifierGroup.create({
    data: {
      tenantId: tenant.id,
      name: "Topping",
      maxSelect: 1,
      modifiers: { create: { tenantId: tenant.id, name: "Pearl", priceDelta: 10_000 } },
    },
    include: { modifiers: true },
  });
  const tea = await prisma.menuItem.create({
    data: {
      tenantId: tenant.id,
      categoryId: drinks.id,
      name: "Tea",
      basePrice: 29_000,
      stationCode: "HOT",
      modifierGroups: { create: { modifierGroupId: topping.id } },
    },
  });
  const rice = await prisma.menuItem.create({
    data: { tenantId: tenant.id, categoryId: food.id, name: "Rice", basePrice: 65_000, stationCode: "HOT" },
  });
  const bun = await prisma.menuItem.create({
    data: { tenantId: tenant.id, categoryId: food.id, name: "Bun", basePrice: 5_000, stationCode: "HOT" },
  });
  const foreignCat = await prisma.menuCategory.create({ data: { tenantId: other.id, name: "X" } });
  const foreignItem = await prisma.menuItem.create({
    data: { tenantId: other.id, categoryId: foreignCat.id, name: "X", basePrice: 1_000 },
  });
  const point = await prisma.salePoint.create({
    data: { branchId: vn.id, name: "T1", tableCode: `smk-promo-${Date.now()}` },
  });

  const person = (code: string, role: "OWNER" | "MANAGER") =>
    prisma.staff.create({
      data: { tenantId: tenant.id, branchId: vn.id, code, name: `Smoke ${role}`, role, pinHash: "scrypt$00$00" },
    });
  const ownerRow = await person("P01", "OWNER");
  const managerRow = await person("P02", "MANAGER");
  const asStaff = (id: string): Promise<CurrentStaff> =>
    prisma.staff.findUniqueOrThrow({ where: { id }, include: { branch: true } });

  return {
    tenant,
    vn,
    jp,
    th,
    foreignBranch,
    drinks,
    food,
    tea,
    rice,
    bun,
    pearl: topping.modifiers[0],
    foreignItem,
    point,
    owner: await asStaff(ownerRow.id),
    manager: await asStaff(managerRow.id),
  };
}

type Fixture = Awaited<ReturnType<typeof seedFixture>>;

type PromoOptions = Partial<{
  name: string;
  kind: "PERCENT" | "AMOUNT";
  value: number;
  startMinute: number | null;
  endMinute: number | null;
  itemIds: string[];
  categoryIds: string[];
  branchIds: string[];
  isActive: boolean;
}>;

/** โปรทดสอบ — ค่าเริ่มต้น: −20% หมวด Drinks ทุกวัน 14:00–17:00 ทุกร้าน */
async function promo(fx: Fixture, over: PromoOptions = {}) {
  return prisma.promotion.create({
    data: {
      tenantId: fx.tenant.id,
      name: over.name ?? "Happy hour",
      kind: over.kind ?? "PERCENT",
      value: over.value ?? 2_000,
      startDay: "2026-01-01",
      startMinute: over.startMinute === undefined ? 14 * 60 : over.startMinute,
      endMinute: over.endMinute === undefined ? 17 * 60 : over.endMinute,
      isActive: over.isActive ?? true,
      items: { create: (over.itemIds ?? []).map((menuItemId) => ({ menuItemId })) },
      categories: { create: (over.categoryIds ?? [fx.drinks.id]).map((categoryId) => ({ categoryId })) },
      branches: { create: (over.branchIds ?? []).map((branchId) => ({ branchId })) },
    },
  });
}

async function offAll(fx: Fixture) {
  await prisma.promotion.updateMany({ where: { tenantId: fx.tenant.id }, data: { isActive: false } });
}

async function sectionB(fx: Fixture) {
  console.log("\n── B. resolver ───────────────────────────────────────────────────\n");
  const T15 = at("2026-01-15", "15:00", "+07:00");
  const T18 = at("2026-01-15", "18:00", "+07:00");
  const T13 = at("2026-01-15", "13:00", "+07:00"); // = 15:00 ที่โตเกียว
  const vnClockRef = { id: fx.vn.id, tenantId: fx.tenant.id, timezone: fx.vn.timezone };

  const hh = await promo(fx);
  const teaAt15 = await resolveBranchMenuItem(fx.vn, fx.tea.id, prisma, T15);
  check("เป้าหมวด: Tea ได้โปร 15:00", teaAt15?.promotion?.id === hh.id && teaAt15.promoPrice === 23_200, `${teaAt15?.promoPrice}`);
  check("ราคาเดิมยังอยู่ใน price", teaAt15?.price === 29_000);
  check("unitDiscount = 5.800", teaAt15?.promotion?.unitDiscount === 5_800);
  check("18:00 ไม่มีโปร", (await resolveBranchMenuItem(fx.vn, fx.tea.id, prisma, T18))?.promotion === null);
  check("หมวดอื่นไม่ได้โปร", (await resolveBranchMenuItem(fx.vn, fx.rice.id, prisma, T15))?.promotion === null);
  check("ตัวเลือกไม่ถูกลด (ราคา Pearl คงเดิม)", teaAt15?.groups[0].modifiers[0].price === 10_000);
  check(
    "ร้านโตเกียว: 15:00 HCM = 17:00 โตเกียว = หมดแล้ว",
    (await resolveBranchMenuItem(fx.jp, fx.tea.id, prisma, T15))?.promotion === null,
  );
  check(
    "ร้านโตเกียว: 13:00 HCM = 15:00 โตเกียว = ได้",
    (await resolveBranchMenuItem(fx.jp, fx.tea.id, prisma, T13))?.promotion?.id === hh.id,
  );
  await prisma.menuItemBranchSetting.create({ data: { menuItemId: fx.tea.id, branchId: fx.th.id, price: 300 } });
  const teaTh = await resolveBranchMenuItem(fx.th, fx.tea.id, prisma, T15);
  check("PERCENT ใช้ได้ในร้านคนละสกุล (THB 300 → 240)", teaTh?.promotion?.id === hh.id && teaTh.promoPrice === 240);
  await offAll(fx);

  const onlyVn = await promo(fx, { name: "VN only", branchIds: [fx.vn.id] });
  check("จำกัดร้าน: VN ได้", (await resolveBranchMenuItem(fx.vn, fx.tea.id, prisma, T15))?.promotion?.id === onlyVn.id);
  check("จำกัดร้าน: JP ไม่ได้", (await resolveBranchMenuItem(fx.jp, fx.tea.id, prisma, T13))?.promotion === null);
  await offAll(fx);

  const amount = await promo(fx, { name: "−9.000", kind: "AMOUNT", value: 9_000, categoryIds: [], itemIds: [fx.bun.id, fx.rice.id] });
  const bunAt15 = await resolveBranchMenuItem(fx.vn, fx.bun.id, prisma, T15);
  check("AMOUNT มากกว่าราคา = ราคา 0 ไม่ติดลบ", bunAt15?.promoPrice === 0 && bunAt15.promotion?.unitDiscount === 5_000);
  const riceVn = await resolveBranchMenuItem(fx.vn, fx.rice.id, prisma, T15);
  check("เป้าเมนูรายตัว: Rice ได้ 9.000", riceVn?.promotion?.id === amount.id && riceVn.promoPrice === 56_000);
  await prisma.menuItemBranchSetting.create({ data: { menuItemId: fx.rice.id, branchId: fx.th.id, price: 300 } });
  const riceTh = await resolveBranchMenuItem(fx.th, fx.rice.id, prisma, T15);
  check("AMOUNT ถูกตัดทิ้งในร้านคนละสกุล (THB)", riceTh?.price === 300 && riceTh.promotion === null);

  const bigger = await promo(fx, { name: "−20% rice", itemIds: [fx.rice.id], categoryIds: [] });
  check(
    "สองโปรตรง = ลดมากสุด (20% = 13.000 > 9.000)",
    (await resolveBranchMenuItem(fx.vn, fx.rice.id, prisma, T15))?.promotion?.id === bigger.id,
  );
  await offAll(fx);

  await prisma.menuItemBranchSetting.create({ data: { menuItemId: fx.tea.id, branchId: fx.vn.id, soldOut: true } });
  await promo(fx, { name: "sold out test" });
  check("เมนูหมด = sellable false (หน้าลูกค้ากรองทิ้ง)", (await resolveBranchMenuItem(fx.vn, fx.tea.id, prisma, T15))?.sellable === false);
  await prisma.menuItemBranchSetting.deleteMany({ where: { menuItemId: fx.tea.id, branchId: fx.vn.id } });

  const next = await nextPromotionChangeAt(vnClockRef, T15);
  check("เวลาเปลี่ยนถัดไปตอน 15:00 = 17:00 เวลาร้าน", next?.toISOString() === at("2026-01-15", "17:00", "+07:00").toISOString(), next?.toISOString());
  const nextEvening = await nextPromotionChangeAt(vnClockRef, T18);
  check(
    "หลังโปรจบ = 14:00 วันถัดไป (ข้ามเที่ยงคืนที่ไม่มีอะไรเปลี่ยน)",
    nextEvening?.toISOString() === at("2026-01-16", "14:00", "+07:00").toISOString(),
    nextEvening?.toISOString(),
  );
  const allDay = await promo(fx, { name: "all day", startMinute: null, endMinute: null, categoryIds: [fx.food.id] });
  check(
    "โปรทั้งวันไม่ทำให้เที่ยงคืนเป็นจุดเปลี่ยน (18:00 → ยัง 14:00 พรุ่งนี้)",
    (await nextPromotionChangeAt(vnClockRef, T18))?.toISOString() === at("2026-01-16", "14:00", "+07:00").toISOString(),
  );
  await prisma.promotion.delete({ where: { id: allDay.id } });
  await offAll(fx);
  check("ไม่มีโปรเปิด = null", (await nextPromotionChangeAt(vnClockRef, T15)) === null);

  // menu.ts: basePrice = ราคาที่คิดจริง · listPrice = ราคาก่อนลด · ชื่อโปรตามภาษา
  const shown = await promo(fx, { name: "Giờ vàng", startMinute: null, endMinute: null });
  await prisma.promotion.update({ where: { id: shown.id }, data: { translations: { vi: { name: "Happy hour" } } } });
  const teaMain = await getCustomerMenuItem(fx.vn, fx.tea.id, "en");
  check("เมนูลูกค้า: basePrice = ราคาหลังโปร", teaMain?.basePrice === 23_200);
  check("เมนูลูกค้า: listPrice = ราคาก่อนลด", teaMain?.listPrice === 29_000);
  check("เมนูลูกค้า: ชื่อโปร en = ชื่อหลัก", teaMain?.promotionName === "Giờ vàng");
  check("เมนูลูกค้า: ชื่อโปร vi", (await getCustomerMenuItem(fx.vn, fx.tea.id, "vi"))?.promotionName === "Happy hour");
  const riceRow = (await getCustomerMenu(fx.vn, "vi")).flatMap((c) => c.items).find((i) => i.id === fx.rice.id);
  check("เมนูลูกค้า: ไม่มีโปร = listPrice null", riceRow?.listPrice === null && riceRow.basePrice === 65_000);
  await offAll(fx);
}

/** คืน id โปรทั้งวันที่ถูกใช้ในบิลที่จ่ายแล้ว (หัวข้อ D/E ใช้ต่อ) */
async function sectionC(fx: Fixture): Promise<{ usedPromotionId: string; paymentId: string }> {
  console.log("\n── C. ตะกร้าและบิล ───────────────────────────────────────────────\n");
  // addToCart คิดราคา ณ "ตอนนี้" — ใช้โปรทั้งวันแล้วเปิด/ปิดด้วย isActive แทนการเลื่อนนาฬิกา
  await offAll(fx);
  const allDay = await promo(fx, { name: "All day −20%", startMinute: null, endMinute: null });
  const session = await openOrJoinServiceSession({ tableId: fx.point.id, branchId: fx.vn.id, pax: 2 });
  const base = {
    serviceSessionId: session.id,
    branchId: fx.vn.id,
    tableId: fx.point.id,
    timezone: fx.vn.timezone,
    note: null,
  };

  await addToCart({ ...base, menuItemId: fx.tea.id, quantity: 2, modifierIds: [fx.pearl.id] });
  let cart = await getCart(session.id);
  let line = cart!.items[0];
  check(
    "snapshot โปรลงบรรทัด",
    line.promotionId === allDay.id && line.promotionNameSnapshot === "All day −20%" && line.unitDiscount === 5_800,
    `${line.promotionId} ${line.promotionNameSnapshot} ${line.unitDiscount}`,
  );
  check("unitPriceSnapshot = ราคาก่อนลด", line.unitPriceSnapshot === 29_000);
  check("lineTotal = (29.000 − 5.800 + 10.000) × 2", line.lineTotal === 66_400, `${line.lineTotal}`);
  await addToCart({ ...base, menuItemId: fx.tea.id, quantity: 1, modifierIds: [fx.pearl.id] });
  cart = await getCart(session.id);
  check("ใส่ซ้ำช่วงโปรเดียวกัน = รวมบรรทัดเดิม", cart!.items.length === 1 && cart!.items[0].quantity === 3);

  await prisma.promotion.update({ where: { id: allDay.id }, data: { isActive: false } });
  await setCartLineQuantity(session.id, line.id, 3);
  cart = await getCart(session.id);
  line = cart!.items[0];
  check("แก้จำนวนหลังโปรจบ ส่วนลดคงเดิม", line.unitDiscount === 5_800 && line.lineTotal === 99_600, `${line.lineTotal}`);
  await addToCart({ ...base, menuItemId: fx.tea.id, quantity: 1, modifierIds: [fx.pearl.id] });
  cart = await getCart(session.id);
  check("ใส่เมนูเดิมหลังโปรจบ = บรรทัดใหม่ (ไม่รวม)", cart!.items.length === 2);
  const fresh = cart!.items.find((item) => item.unitDiscount === 0);
  check("บรรทัดใหม่ราคาเต็ม", fresh?.lineTotal === 39_000 && fresh.promotionId === null);

  await placeOrder(session.id, {});
  let billed = await getSessionBill(fx.vn.id, session.id);
  check(
    "บรรทัดบิลมี promotionName + promotionDiscount",
    billed!.lines.some((l) => l.promotionName === "All day −20%" && l.promotionDiscount === 17_400),
  );
  check("unitPrice บนบิล × จำนวน = lineTotal", billed!.lines.every((l) => l.unitPrice * l.quantity === l.lineTotal));
  check("promotionTotal = 17.400", billed!.promotionTotal === 17_400, `${billed!.promotionTotal}`);
  const rates = { serviceChargeBp: fx.vn.serviceChargeBp, vatRateBp: fx.vn.vatRateBp, pricesIncludeVat: fx.vn.pricesIncludeVat };
  check(
    "grandTotal = calculateBill(subtotal หลังลด)",
    billed!.bill.grandTotal === calculateBill({ subtotal: 99_600 + 39_000, rates }).grandTotal,
  );

  // มื้อพนักงานซ้อนบนยอดหลังโปร
  await prisma.serviceSession.update({ where: { id: session.id }, data: { staffCustomerId: fx.manager.id } });
  billed = await getSessionBill(fx.vn.id, session.id);
  const mealDiscount = staffMealDiscountAmount(138_600, fx.vn.staffMealDiscountBp);
  check("มื้อพนักงานคิดบนยอดหลังโปร", billed!.bill.discountAmount === mealDiscount, `${billed!.bill.discountAmount}`);
  check(
    "grandTotal รวมมื้อพนักงาน = calculateBill",
    billed!.bill.grandTotal === calculateBill({ subtotal: 138_600, discountAmount: mealDiscount, rates }).grandTotal,
  );

  const paid = await takePayment(fx.owner, fx.point.id, {
    method: "CASH",
    receivedAmount: billed!.bill.grandTotal,
    expectedTotal: billed!.bill.grandTotal,
    sessionId: session.id,
  });
  check("รับเงินได้", paid.ok, paid.ok ? "" : paid.errorKey);
  const paymentId = paid.ok ? paid.paymentId : "";
  const receipt = await getPayment(fx.vn.id, paymentId);
  check("Payment = ยอดบิล", receipt?.payment.grandTotal === billed!.bill.grandTotal);
  check("ใบเสร็จ: promotionTotal = 17.400", receipt?.promotionTotal === 17_400);
  check("ใบเสร็จ: บรรทัดมีชื่อโปร", receipt?.lines.some((l) => l.promotionName === "All day −20%") === true);

  return { usedPromotionId: allDay.id, paymentId };
}

async function sectionD(fx: Fixture, usedPromotionId: string) {
  console.log("\n── D. หลังร้าน ───────────────────────────────────────────────────\n");
  const input = (over: Partial<PromotionInput> = {}): PromotionInput => ({
    name: "Giờ vàng",
    nameVi: "Happy hour",
    nameLo: "ຊົ່ວໂມງທອງ",
    kind: "PERCENT",
    value: 2_000,
    startDay: "2026-01-01",
    endDay: null,
    weekdays: 127,
    startMinute: 840,
    endMinute: 1020,
    menuItemIds: [],
    categoryIds: [fx.drinks.id],
    allBranches: true,
    branchIds: [],
    ...over,
  });

  const denied = await createPromotion(fx.manager, input());
  check("ผู้จัดการสร้างไม่ได้ (ด่านสิทธิ์)", !denied.ok && denied.errorKey === "error.cannot_manage_promotions");
  const created = await createPromotion(fx.owner, input());
  check("เจ้าของสร้างได้", created.ok, created.ok ? "" : created.errorKey);
  const id = created.ok ? created.id : "";
  const row = await prisma.promotion.findUnique({ where: { id }, include: { categories: true } });
  check("บันทึกค่าครบ + tenantId จาก staff", row?.tenantId === fx.tenant.id && row.value === 2_000 && row.categories.length === 1);
  check("บันทึกชื่อเวียดนาม + ลาวใน translations", JSON.stringify(row?.translations) === JSON.stringify({ lo: { name: "ຊົ່ວໂມງທອງ" }, vi: { name: "Happy hour" } }));
  check("AuditLog promotion.create", (await prisma.auditLog.count({ where: { action: "promotion.create", entityId: id } })) === 1);

  const bad = async (over: Partial<PromotionInput>, key: string, label: string) => {
    const result = await createPromotion(fx.owner, input(over));
    check(label, !result.ok && result.errorKey === key, result.ok ? "ok" : result.errorKey);
  };
  await bad({ name: "  " }, "error.promo_name_required", "ชื่อว่าง");
  await bad({ value: 0 }, "error.promo_value_invalid", "0%");
  await bad({ value: 10_001 }, "error.promo_value_invalid", "เกิน 100%");
  await bad({ value: Number.NaN }, "error.promo_value_invalid", "ค่าอ่านไม่ออก (NaN)");
  await bad({ kind: "AMOUNT", value: 0 }, "error.promo_value_invalid", "จำนวนเงิน 0");
  await bad({ categoryIds: [], menuItemIds: [] }, "error.promo_target_required", "ไม่มีเป้า");
  await bad({ weekdays: 0 }, "error.promo_weekdays_required", "ไม่มีวันในสัปดาห์");
  await bad({ endDay: "2025-12-31" }, "error.promo_dates_invalid", "endDay ก่อน startDay");
  await bad({ startDay: "2026-13-01" }, "error.promo_dates_invalid", "วันที่ผิดรูป");
  await bad({ startMinute: 1020, endMinute: 840 }, "error.promo_time_invalid", "end ≤ start");
  await bad({ startMinute: 840, endMinute: null }, "error.promo_time_invalid", "มีเวลาเดียว");
  await bad({ startMinute: Number.NaN, endMinute: 900 }, "error.promo_time_invalid", "เวลาอ่านไม่ออก (NaN)");
  await bad({ menuItemIds: [fx.foreignItem.id] }, "error.promo_target_not_found", "เมนูของเชนอื่น");
  await bad({ allBranches: false, branchIds: [fx.foreignBranch.id] }, "error.promo_target_not_found", "ร้านของเชนอื่น");
  // รีวิว (Important 1): ปิด "ทุกร้าน" แต่ไม่เลือกร้านเลย ต้องไม่กลายเป็นโปรทั้งเชนเงียบ ๆ
  await bad({ allBranches: false, branchIds: [] }, "error.promo_branches_required", "ไม่ใช่ทุกร้านแต่ไม่เลือกร้าน = ปฏิเสธ");
  const allWithList = await createPromotion(fx.owner, input({ allBranches: true, branchIds: [fx.vn.id] }));
  check(
    "ทุกร้าน = ไม่เก็บรายการร้าน (ไม่สนรายการที่ติดมา)",
    allWithList.ok && (await prisma.promotionBranch.count({ where: { promotionId: allWithList.id } })) === 0,
  );
  if (allWithList.ok) await prisma.promotion.delete({ where: { id: allWithList.id } });

  const updated = await updatePromotion(fx.owner, id, input({ value: 3_000, allBranches: false, branchIds: [fx.vn.id] }));
  const log = await prisma.auditLog.findFirst({ where: { action: "promotion.update", entityId: id } });
  const meta = log?.metadata as { before?: { value?: number }; after?: { value?: number } } | null;
  check("แก้ได้ + AuditLog มีค่าก่อน/หลัง", updated.ok && meta?.before?.value === 2_000 && meta.after?.value === 3_000);
  check(
    "แก้แล้วตารางเชื่อมถูกเขียนใหม่ทั้งชุด",
    (await prisma.promotionBranch.count({ where: { promotionId: id } })) === 1 &&
      (await prisma.promotionCategory.count({ where: { promotionId: id } })) === 1,
  );
  check("ผู้จัดการแก้ไม่ได้", !(await updatePromotion(fx.manager, id, input())).ok);
  // รีวิว (Important 1): ร้านที่ถูกปิดใช้งานทีหลังต้องคงอยู่ในโปรเมื่อแก้ ไม่ใช่ทำให้โปรขยายเป็นทั้งเชน
  await prisma.branch.update({ where: { id: fx.vn.id }, data: { isActive: false } });
  const keepInactive = await updatePromotion(fx.owner, id, input({ value: 3_000, allBranches: false, branchIds: [fx.vn.id] }));
  check(
    "แก้โปรที่ผูกร้านที่ปิดแล้ว = ยังผูกร้านนั้น",
    keepInactive.ok &&
      (await prisma.promotionBranch.findMany({ where: { promotionId: id } })).map((row) => row.branchId).join() === fx.vn.id,
    keepInactive.ok ? "" : keepInactive.errorKey,
  );
  await prisma.branch.update({ where: { id: fx.vn.id }, data: { isActive: true } });
  const otherTenantPromo = await prisma.promotion.create({
    data: { tenantId: fx.foreignBranch.tenantId, name: "x", kind: "PERCENT", value: 1_000, startDay: "2026-01-01" },
  });
  const crossUpdate = await updatePromotion(fx.owner, otherTenantPromo.id, input());
  check("แก้โปรของเชนอื่นไม่ได้ (not found)", !crossUpdate.ok && crossUpdate.errorKey === "error.promo_not_found");
  check("ลบโปรของเชนอื่นไม่ได้", !(await deletePromotion(fx.owner, otherTenantPromo.id)).ok);

  const toggled = await setPromotionActive(fx.owner, id, false);
  check(
    "ปิดได้ + AuditLog promotion.toggle",
    toggled.ok && (await prisma.auditLog.count({ where: { action: "promotion.toggle", entityId: id } })) === 1,
  );
  check("ผู้จัดการเปิด/ปิดไม่ได้", !(await setPromotionActive(fx.manager, id, true)).ok);
  const list = await listPromotions(fx.manager);
  check("ผู้จัดการอ่านรายการได้ · สถานะ off", list.find((r) => r.id === id)?.status === "off");
  check("รายการไม่ปนโปรของเชนอื่น", !list.some((r) => r.id === otherTenantPromo.id));
  const edit = await getPromotionForEdit(fx.owner, id);
  check("อ่านเพื่อแก้: nameVi + nameLo + branchIds", edit?.nameVi === "Happy hour" && edit.nameLo === "ຊົ່ວໂມງທອງ" && edit.branchIds.join() === fx.vn.id);

  const unused = await deletePromotion(fx.owner, id);
  check(
    "ลบโปรที่ยังไม่ถูกใช้ = หายจริง",
    unused.ok && !unused.deactivated && (await prisma.promotion.count({ where: { id } })) === 0,
  );
  const used = await deletePromotion(fx.owner, usedPromotionId);
  check(
    "ลบโปรที่ถูกใช้แล้ว = ปิดแทน",
    used.ok && used.deactivated && (await prisma.promotion.count({ where: { id: usedPromotionId, isActive: false } })) === 1,
  );
  check(
    "AuditLog promotion.delete",
    (await prisma.auditLog.count({ where: { action: "promotion.delete", entityId: usedPromotionId } })) === 1,
  );
  check(
    "บรรทัดเดิมยังมี snapshot",
    (await prisma.orderItem.count({ where: { promotionId: usedPromotionId, promotionNameSnapshot: "All day −20%" } })) > 0,
  );
}

async function sectionE(fx: Fixture) {
  console.log("\n── E. รายงาน ─────────────────────────────────────────────────────\n");
  const today = branchClock(fx.vn.timezone).dayKey;
  const range = { fromDay: today, toDay: today };
  let report = await getSalesReport(fx.vn.id, range, fx.vn.timezone);
  const row = report.promotions.find((p) => p.name === "All day −20%");
  check(
    "รายงานรวมส่วนลดโปร = 17.400 · 3 ชิ้น (บิลที่จ่ายในหัวข้อ C)",
    row?.discountTotal === 17_400 && row.itemCount === 3,
    JSON.stringify(row),
  );
  check("โปรที่ถูกปิดแล้ว (หัวข้อ D) ยังอยู่ในรายงานด้วยชื่อ snapshot", row?.promotionId !== undefined);
  check("บรรทัดราคาเต็มไม่ถูกนับเป็นโปร", report.promotions.length === 1);

  // บิลที่ยังไม่จ่าย: ส่งครัวแล้วแต่ไม่รับเงิน → ต้องไม่ถูกนับ
  await promo(fx, { name: "Unpaid −20%", startMinute: null, endMinute: null });
  const session = await openOrJoinServiceSession({ tableId: fx.point.id, branchId: fx.vn.id, pax: 1 });
  await addToCart({
    serviceSessionId: session.id,
    branchId: fx.vn.id,
    tableId: fx.point.id,
    timezone: fx.vn.timezone,
    note: null,
    menuItemId: fx.tea.id,
    quantity: 1,
    modifierIds: [],
  });
  await placeOrder(session.id, {});
  report = await getSalesReport(fx.vn.id, range, fx.vn.timezone);
  check("บิลที่ยังไม่จ่ายไม่ถูกนับ", !report.promotions.some((p) => p.name === "Unpaid −20%") && report.promotions.length === 1);
  const empty = await getSalesReport(fx.jp.id, range, fx.jp.timezone);
  check("ร้านที่ไม่มีบิล = รายการโปรว่าง", Array.isArray(empty.promotions) && empty.promotions.length === 0);
}

async function main() {
  console.log("\n── 0. สูตรพื้นฐาน ────────────────────────────────────────────────\n");
  check("lineTotalOf หักส่วนลดต่อชิ้นก่อนคูณจำนวน", lineTotalOf(29_000, 10_000, 2, 5_800) === 66_400);
  check("lineTotalOf ส่วนลด 0 = สูตรเดิม", lineTotalOf(29_000, 10_000, 2, 0) === 78_000);
  check("applyRate ปัดครึ่งขึ้น (29.000 × 20%)", applyRate(29_000, 2_000) === 5_800);
  check("applyRate ปัดครึ่งขึ้น (25 × 10%)", applyRate(25, 1_000) === 3);
  check("percentToBp('20') = 2000", percentToBp("20") === 2_000);
  check("percentToBp('12.5') = 1250", percentToBp("12.5") === 1_250);
  check("percentToBp('abc') = NaN", Number.isNaN(percentToBp("abc")));
  check("bpToPercentText(2000) = '20'", bpToPercentText(2_000) === "20");
  check("bpToPercentText(1250) = '12.5'", bpToPercentText(1_250) === "12.5");
  check("bpToPercentText(5) = '0.05'", bpToPercentText(5) === "0.05");
  check(
    "OrderItem มีคอลัมน์ unitDiscount (default 0)",
    (
      await prisma.$queryRaw<Array<{ n: bigint }>>`
        SELECT count(*) AS n FROM information_schema.columns
        WHERE table_name = 'order_items' AND column_name = 'unitDiscount'`
    )[0].n === BigInt(1),
  );

  sectionA();

  await cleanup();
  const fx = await seedFixture();

  try {
    await sectionB(fx);
    const { usedPromotionId } = await sectionC(fx);
    await sectionD(fx, usedPromotionId);
    await sectionE(fx);
  } finally {
    await cleanup();
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    console.log(`\nรวม ${passed + failed} เคส — PASS ${passed} · FAIL ${failed}`);
    await stopRealtime();
    await prisma.$disconnect();
  });
