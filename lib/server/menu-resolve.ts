import "server-only";

import type { Prisma } from "@/lib/generated/prisma/client";
import { pickPromotion } from "@/lib/promotion";
import { prisma } from "@/lib/server/db";
import { menuScopeFor, ownerOf, type MenuBranch, type MenuOwner } from "@/lib/server/menu-scope";
import { livePromotionsAt, loadBranchPromotions, type LoadedPromotion } from "@/lib/server/promotions";

/**
 * ด่านเดียวที่ตัดสิน "ร้านนี้ขายเมนูนี้ได้ไหม ราคาเท่าไหร่ ส่งครัวไหน" (spec เมนูกลางของเชน §4)
 *
 * ทุกทางที่อ่านเมนูผ่านที่นี่: หน้าลูกค้า · POS · ตะกร้า · หลังร้าน · หน้าเชน
 * — ที่เดียวที่อ่านค่าตั้งต่อร้าน · ที่เดียวที่เลือกราคา · ที่เดียวที่หาสถานีจากรหัส
 * ถ้ามีสองที่คิดราคา หน้าจอจะโชว์ราคาหนึ่งแต่ตะกร้าเก็บอีกราคา (บทเรียนเดียวกับ calculateBill())
 *
 * **ราคาโปรโมชันตัดสินที่นี่ด้วย** (spec โปรโมชัน 2026-09-29 §4.3): `promotion` + `promoPrice` ต่อเมนู
 * คิด ณ `now` ตามเวลาของร้าน · ห้ามจอไหนคิดส่วนลดเอง
 */
export type SellReason = "chain_stopped" | "not_offered" | "sold_out" | "no_price" | "no_station";

type Db = Prisma.TransactionClient | typeof prisma;

function itemInclude(branchId: string) {
  return {
    category: { select: { id: true, name: true, branchId: true, isAvailable: true, translations: true } },
    branchSettings: { where: { branchId } },
    modifierGroups: {
      where: { modifierGroup: { isActive: true } },
      orderBy: { sortOrder: "asc" },
      include: {
        modifierGroup: {
          include: {
            modifiers: {
              orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
              include: { branchSettings: { where: { branchId } } },
            },
          },
        },
      },
    },
  } satisfies Prisma.MenuItemInclude;
}

type ItemRow = Prisma.MenuItemGetPayload<{ include: ReturnType<typeof itemInclude> }>;
type ModifierRow = ItemRow["modifierGroups"][number]["modifierGroup"]["modifiers"][number];

type Context = { sameCurrency: boolean; stations: Map<string, string>; promotions: LoadedPromotion[] };

async function loadContext(branch: MenuBranch, db: Db, now: Date): Promise<Context> {
  const [tenant, stations, branchRow, promotions] = await Promise.all([
    db.tenant.findUniqueOrThrow({ where: { id: branch.tenantId }, select: { menuCurrency: true } }),
    db.station.findMany({
      where: { branchId: branch.id, isActive: true },
      select: { id: true, code: true },
    }),
    db.branch.findUniqueOrThrow({ where: { id: branch.id }, select: { timezone: true } }),
    loadBranchPromotions(branch, db),
  ]);
  const sameCurrency = tenant.menuCurrency === branch.currency;

  return {
    sameCurrency,
    stations: new Map(stations.map((station) => [station.code, station.id])),
    // โปรจำนวนเงินอยู่ในสกุลของเชน — ร้านคนละสกุลใช้ไม่ได้ (กติกาเดียวกับราคาเชน · ไม่แปลงอัตราแลกเปลี่ยน)
    promotions: livePromotionsAt(promotions, branchRow.timezone, now).filter(
      (promotion) => promotion.kind === "PERCENT" || sameCurrency,
    ),
  };
}

/** ของที่ปิด (isAvailable = false) มีความหมายตามเจ้าของแถว: ของเชน = หยุดทั้งเชน · ของร้าน = ของหมดที่ร้าน */
function closedReason(owner: MenuOwner): SellReason {
  return owner === "chain" ? "chain_stopped" : "sold_out";
}

function resolveModifier(row: ModifierRow, ctx: Context) {
  const owner = ownerOf(row);
  const setting = owner === "chain" ? (row.branchSettings[0] ?? null) : null;
  const reasons: SellReason[] = [];

  if (!row.isAvailable) reasons.push(closedReason(owner));
  if (setting?.soldOut) reasons.push("sold_out");

  /**
   * ราคาเชนใช้ได้เมื่อสกุลตรงกัน — **ยกเว้น 0** ซึ่งไม่มีหน่วย (ตัวเลือกฟรีของเชนเลือกได้ทุกร้าน
   * โดยไม่ต้องให้ร้านคนละสกุลมาตั้งราคา 0 ทีละตัว) · ไม่แปลงอัตราแลกเปลี่ยนเด็ดขาด
   */
  const price =
    owner === "branch"
      ? row.priceDelta
      : (setting?.price ?? (ctx.sameCurrency || row.priceDelta === 0 ? row.priceDelta : null));

  if (price === null) reasons.push("no_price");

  return {
    id: row.id,
    name: row.name,
    // คำแปลส่งต่อดิบ ๆ — เลือกภาษาที่ `lib/server/menu.ts` ด้วย `localizedMenuText()` (ไฟล์นี้ตัดสินเรื่องขายได้/ราคาเท่านั้น)
    translations: row.translations,
    imageUrl: row.imageUrl,
    sortOrder: row.sortOrder,
    owner,
    isAvailable: row.isAvailable,
    chainPrice: row.priceDelta,
    setting: setting ? { soldOut: setting.soldOut, price: setting.price } : null,
    price,
    sellable: reasons.length === 0,
    reasons,
  };
}

export type ResolvedModifier = ReturnType<typeof resolveModifier>;

function resolveItem(row: ItemRow, ctx: Context) {
  const owner = ownerOf(row);
  const setting = owner === "chain" ? (row.branchSettings[0] ?? null) : null;
  const reasons: SellReason[] = [];

  if (!row.category.isAvailable) reasons.push(closedReason(ownerOf(row.category)));
  if (!row.isAvailable) reasons.push(closedReason(owner));
  if (setting && !setting.offered) reasons.push("not_offered");
  if (setting?.soldOut) reasons.push("sold_out");

  const price =
    owner === "branch" ? row.basePrice : (setting?.price ?? (ctx.sameCurrency ? row.basePrice : null));

  if (price === null) reasons.push("no_price");

  let stationId: string | null = null;

  if (row.stationCode !== null) {
    stationId = ctx.stations.get(row.stationCode) ?? null;
    // ไม่ปล่อยให้ของที่ต้องผ่านครัวถูกขายในร้านที่ไม่มีครัวรับ (ของจะไม่ขึ้นจอใครเลย)
    if (stationId === null) reasons.push("no_station");
  }

  const groups = row.modifierGroups.map(({ modifierGroup: group }) => ({
    id: group.id,
    name: group.name,
    translations: group.translations,
    required: group.required,
    minSelect: group.minSelect,
    maxSelect: group.maxSelect,
    owner: ownerOf(group),
    modifiers: group.modifiers.map((modifier) => resolveModifier(modifier, ctx)),
  }));

  /**
   * กลุ่มที่ต้องเลือกอย่างน้อย N แต่ร้านนี้เหลือตัวเลือกที่ขายได้ไม่ถึง N
   * = ลูกค้าติดหน้าเลือกตลอดกาล → ถือว่าเมนูขายไม่ได้ตั้งแต่ต้น
   */
  const stuck = groups.some(
    (group) =>
      group.modifiers.filter((modifier) => modifier.sellable).length <
      Math.max(group.minSelect, group.required ? 1 : 0),
  );

  if (stuck && !reasons.includes("sold_out")) reasons.push("sold_out");

  const priceSource: "chain" | "branch" | "own" =
    owner === "branch" ? "own" : setting?.price != null ? "branch" : "chain";

  // โปร: เป้าเป็นเมนูรายตัวหรือทั้งหมวด · ลดเฉพาะราคาฐาน (ตัวเลือกไม่ลด) · ไม่มีราคา = ไม่มีโปร
  const picked =
    price === null
      ? null
      : pickPromotion(
          ctx.promotions.filter(
            (promotion) => promotion.itemIds.has(row.id) || promotion.categoryIds.has(row.categoryId),
          ),
          price,
        );

  return {
    id: row.id,
    name: row.name,
    description: row.description,
    translations: row.translations,
    imageUrl: row.imageUrl,
    categoryId: row.categoryId,
    categoryName: row.category.name,
    categoryTranslations: row.category.translations,
    sortOrder: row.sortOrder,
    owner,
    isAvailable: row.isAvailable,
    basePrice: row.basePrice,
    stationCode: row.stationCode,
    setting: setting ? { offered: setting.offered, soldOut: setting.soldOut, price: setting.price } : null,
    price,
    priceSource,
    promotion: picked
      ? {
          id: picked.promotion.id,
          name: picked.promotion.name,
          translations: picked.promotion.translations,
          unitDiscount: picked.unitDiscount,
        }
      : null,
    /** ราคาที่คิดจริงเมื่อมีโปร (ราคา − ส่วนลดต่อชิ้น) · null = ไม่มีโปร ใช้ `price` */
    promoPrice: picked && price !== null ? price - picked.unitDiscount : null,
    stationId,
    sellable: reasons.length === 0,
    reasons,
    groups,
  };
}

export type ResolvedItem = ReturnType<typeof resolveItem>;
export type ResolvedGroup = ResolvedItem["groups"][number];

/** เรียงของเชนก่อนของร้าน แล้วตามลำดับ — ตรงกับการเรียงของปุ่มขึ้น/ลงในหลังร้าน */
const ORDER = [
  { branchId: { sort: "asc", nulls: "first" } },
  { sortOrder: "asc" },
  { name: "asc" },
] satisfies Prisma.MenuItemOrderByWithRelationInput[];

/** ทั้งเมนูของร้าน (รวมของที่ขายไม่ได้ — หลังร้านต้องเห็น · หน้าลูกค้ากรอง `sellable` เอง) */
export async function resolveBranchMenu(branch: MenuBranch, db: Db = prisma, now: Date = new Date()) {
  const [ctx, categories] = await Promise.all([
    loadContext(branch, db, now),
    db.menuCategory.findMany({
      where: menuScopeFor(branch),
      orderBy: ORDER,
      include: {
        items: { where: menuScopeFor(branch), orderBy: ORDER, include: itemInclude(branch.id) },
      },
    }),
  ]);

  return categories.map((category) => ({
    id: category.id,
    name: category.name,
    translations: category.translations,
    sortOrder: category.sortOrder,
    owner: ownerOf(category),
    isAvailable: category.isAvailable,
    items: category.items.map((item) => resolveItem(item, ctx)),
  }));
}

export type ResolvedCategory = Awaited<ReturnType<typeof resolveBranchMenu>>[number];

/** เมนูรายการเดียว — null เมื่อร้านนี้มองไม่เห็นแถวนั้น (id ของร้านอื่น/เชนอื่น) */
export async function resolveBranchMenuItem(
  branch: MenuBranch,
  menuItemId: string,
  db: Db = prisma,
  now: Date = new Date(),
) {
  const [ctx, row] = await Promise.all([
    loadContext(branch, db, now),
    db.menuItem.findFirst({
      where: { id: menuItemId, ...menuScopeFor(branch) },
      include: itemInclude(branch.id),
    }),
  ]);

  return row ? resolveItem(row, ctx) : null;
}
