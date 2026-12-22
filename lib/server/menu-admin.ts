import "server-only";

import { Prisma } from "@/lib/generated/prisma/client";
import type { Currency } from "@/lib/generated/prisma/enums";
import { applyTranslationPatch, type TranslationPatch } from "@/lib/menu-i18n";
import { parseMoneyInput } from "@/lib/money";
import { canEditChainMenu, canEditMenu, canToggleMenuAvailability } from "@/lib/rbac";
import { REALTIME_EVENT_VERSION } from "@/lib/realtime-events";
import { prisma } from "@/lib/server/db";
import { resolveBranchMenu, resolveBranchMenuItem } from "@/lib/server/menu-resolve";
import { menuScopeFor, ownerOf, ownerScope, type MenuBranch, type MenuOwner } from "@/lib/server/menu-scope";
import { publishRealtimeEvent } from "@/lib/server/realtime";
import type { CurrentStaff } from "@/lib/server/staff-session";
import type { MessageParams } from "@/lib/i18n/translate";
import { countKey } from "@/lib/i18n/translate";
import type { MessageKey } from "@/lib/i18n/vi";

/**
 * จัดการเมนูจากหลังร้าน (โมดูล 04) — เมนูกลางของเชน (spec 2026-09-24)
 *
 * ── ทำไมไม่ยัดลง lib/server/menu.ts ────────────────────────────────────
 * ไฟล์นั้นเป็นทาง "อ่าน" ของหน้าลูกค้า ซึ่งเห็นเฉพาะของที่ขายได้
 * แต่หลังร้านต้องเห็นของที่ปิดขายอยู่ด้วย (ไม่งั้นจะเปิดกลับไม่ได้เลย)
 * ถ้าเอามารวมไฟล์เดียวจะเกิด flag `includeUnavailable` วิ่งไปทุกฟังก์ชัน
 * แล้ววันหนึ่งจะมีใครลืมส่ง แล้วเมนูที่ปิดอยู่จะโผล่บนมือถือลูกค้าโดยไม่มีอะไรฟ้อง
 *
 * ── กฎประจำไฟล์นี้ ─────────────────────────────────────────────────────
 * 1. ทุกฟังก์ชันที่เขียนข้อมูลรับ `staff` แล้วตรวจสิทธิ์เองเป็นบรรทัดแรก
 * 2. ทุก query กรองด้วย `menuScopeFor(staff.branch)` (ของเชน + ของร้านตัวเอง) — id จากฟอร์มเชื่อไม่ได้
 *    · แถวของเชนแก้ได้เฉพาะ `canEditChainMenu` · ค่าตั้งต่อร้านเขียนด้วย `staff.branchId` เสมอ
 * 3. ทุกการเปลี่ยนแปลงเขียน `AuditLog` **ในทรานแซกชันเดียวกัน** พร้อม `scope` (chain/branch)
 *    และเก็บค่าก่อน-หลังของราคาเสมอ (ช่องโกงหลักตามที่เล่มเตือนไว้ในบทที่ 13)
 * 4. `publishRealtimeEvent()` เรียกหลัง commit เท่านั้น — แก้ของเชนแจ้งทุกร้านในเชน
 */

/** ชนิดของสิ่งที่แก้ได้ในหลังร้าน — ใช้เป็นตัวเลือกในฟอร์มที่ใช้ action ร่วมกัน */
export type MenuEntity = "category" | "menuItem" | "modifierGroup" | "modifier";

const MENU_ENTITIES: readonly MenuEntity[] = [
  "category",
  "menuItem",
  "modifierGroup",
  "modifier",
];

/**
 * คีย์ข้อความ "ไม่พบ<ของ>ในร้านของคุณ" ต่อชนิดของ entity
 *
 * เดิมเป็นคำนามภาษาอังกฤษที่เอาไปแทรกกลางประโยค — ทำแบบนั้นข้ามภาษาไม่ได้
 * เพราะเวียดนามเรียงคำต่างออกไป และคำนามเองก็ต้องแปล
 */
const ENTITY_NOT_FOUND_KEY: Record<MenuEntity, MessageKey> = {
  category: "error.entity_not_found.category",
  menuItem: "error.entity_not_found.menuItem",
  modifierGroup: "error.entity_not_found.modifierGroup",
  modifier: "error.entity_not_found.modifier",
};

/** ความล้มเหลวหนึ่งครั้ง = คีย์ + ค่าที่ต้องแทรก (ไม่ใช่ประโยค) */
type MenuFailure = { errorKey: MessageKey; params?: MessageParams };

export type MenuAdminResult<T = object> = ({ ok: true } & T) | { ok: false; errorKey: MessageKey; params?: MessageParams };

const CHAIN_DENIED = { ok: false, errorKey: "error.cannot_edit_chain_menu" } as const;

/**
 * คำแปลชื่อเมนู (`lib/menu-i18n.ts`) — **undefined = ไม่แตะของเดิม** (ผู้เรียกที่ไม่รู้จักคำแปล เช่นสคริปต์เก่า ไม่ล้างให้) ·
 * null = ล้าง (Json nullable ต้องส่ง `Prisma.DbNull` ไม่ใช่ null ตรง ๆ) · object = เขียนทับ **เฉพาะภาษา/ช่องที่ส่งมา** (`applyTranslationPatch()`)
 */
function translationsData(current: { translations: unknown } | null | undefined, patch: TranslationPatch | null | undefined) {
  if (patch === undefined) {
    return {};
  }

  const translations = patch === null ? null : applyTranslationPatch(current?.translations, patch);

  return { translations: translations === null ? Prisma.DbNull : (translations as Prisma.InputJsonValue) };
}

/** แถวของใคร → ต้องมีสิทธิ์อะไร (ของเชนแก้ครั้งเดียวกระทบทุกร้าน จึงแคบกว่า) */
function canEditOwner(staff: CurrentStaff, owner: MenuOwner): boolean {
  return owner === "chain" ? canEditChainMenu(staff.role) : canEditMenu(staff.role);
}

/** สกุลของราคาที่กำลังพิมพ์ — ราคาเชนอยู่ในสกุลของเชน ไม่ใช่สกุลของร้านที่เจ้าของบังเอิญยืนอยู่ */
async function priceCurrency(staff: CurrentStaff, owner: MenuOwner): Promise<Currency> {
  if (owner === "branch") {
    return staff.branch.currency;
  }

  const tenant = await prisma.tenant.findUniqueOrThrow({
    where: { id: staff.branch.tenantId },
    select: { menuCurrency: true },
  });

  return tenant.menuCurrency;
}

/** เจ้าของของแถวใหม่ — ของเชนไม่ผูกร้าน · ของร้านผูกร้านที่กำลังทำงาน */
function ownerData(staff: CurrentStaff, owner: MenuOwner) {
  return { tenantId: staff.branch.tenantId, branchId: owner === "chain" ? null : staff.branchId };
}

// ─────────────────────────────────────────────────────────────────────────────
// อ่าน
// ─────────────────────────────────────────────────────────────────────────────

export type MenuTree = Awaited<ReturnType<typeof getMenuTree>>;
export type MenuItemForEdit = NonNullable<Awaited<ReturnType<typeof getMenuItemForEdit>>>;
export type AdminModifierGroups = Awaited<ReturnType<typeof getModifierGroups>>;

/**
 * หมวดทั้งหมด → เมนูในหมวด (รวมของที่ขายไม่ได้ พร้อมเหตุผล) ของร้านที่กำลังทำงาน
 *
 * อ่านผ่าน `resolveBranchMenu()` ตัวเดียวกับหน้าลูกค้า — ราคา/สถานะที่หลังร้านเห็น
 * จึงเป็นค่าเดียวกับที่ลูกค้าจ่ายจริงเสมอ และเรียงลำดับเดียวกัน
 */
export async function getMenuTree(branch: MenuBranch) {
  return resolveBranchMenu(branch);
}

/** เมนูหนึ่งรายการ + ของที่ต้องใช้เติมฟอร์ม (หมวด/รหัสสถานี/กลุ่มตัวเลือกที่ร้านนี้มองเห็น) */
export async function getMenuItemForEdit(branch: MenuBranch, menuItemId: string | null) {
  const scope = menuScopeFor(branch);
  const [categories, stations, groups, tenant] = await Promise.all([
    prisma.menuCategory.findMany({
      where: scope,
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true, isAvailable: true, branchId: true },
    }),
    prisma.station.findMany({
      where: { branchId: branch.id, isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { code: true, name: true },
    }),
    prisma.modifierGroup.findMany({
      where: scope,
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true, isActive: true, required: true, branchId: true },
    }),
    prisma.tenant.findUniqueOrThrow({ where: { id: branch.tenantId }, select: { menuCurrency: true } }),
  ]);

  const item = menuItemId
    ? await prisma.menuItem.findFirst({
        where: { id: menuItemId, ...scope },
        include: {
          modifierGroups: { select: { modifierGroupId: true }, orderBy: { sortOrder: "asc" } },
        },
      })
    : null;

  // ขอแก้เมนูที่ไม่มีจริง (หรือของร้านอื่น) → คืน null ให้หน้าจอ notFound()
  if (menuItemId && !item) {
    return null;
  }

  return {
    item,
    owner: item ? ownerOf(item) : null,
    resolved: item ? await resolveBranchMenuItem(branch, item.id) : null,
    categories: categories.map(({ branchId, ...category }) => ({ ...category, owner: ownerOf({ branchId }) })),
    stations,
    groups: groups.map(({ branchId, ...group }) => ({ ...group, owner: ownerOf({ branchId }) })),
    menuCurrency: tenant.menuCurrency,
  };
}

/** กลุ่มตัวเลือกทั้งหมด + ตัวเลือกย่อย (พร้อมค่าตั้งของร้านนี้) + จำนวนเมนูที่ใช้กลุ่มนั้นอยู่ */
export async function getModifierGroups(branch: MenuBranch) {
  const groups = await prisma.modifierGroup.findMany({
    where: menuScopeFor(branch),
    orderBy: [{ branchId: { sort: "asc", nulls: "first" } }, { sortOrder: "asc" }, { name: "asc" }],
    include: {
      modifiers: {
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        include: { branchSettings: { where: { branchId: branch.id } } },
      },
      _count: { select: { menuItems: true } },
    },
  });

  return groups.map((group) => ({ ...group, owner: ownerOf(group) }));
}

export type ModifierGroupForEdit = NonNullable<Awaited<ReturnType<typeof getModifierGroup>>>;

export async function getModifierGroup(branch: MenuBranch, groupId: string) {
  const group = await prisma.modifierGroup.findFirst({
    where: { id: groupId, ...menuScopeFor(branch) },
    include: {
      modifiers: {
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        include: { branchSettings: { where: { branchId: branch.id } } },
      },
    },
  });

  return group ? { ...group, owner: ownerOf(group) } : null;
}

// ─────────────────────────────────────────────────────────────────────────────
// เปิด/ปิดขาย
// ─────────────────────────────────────────────────────────────────────────────

/**
 * กด "ของหมด / มีของ" — งานเดียวที่พนักงานหน้าร้านและครัวทำได้บนจอนี้
 *
 * ── ความหมายต่างกันตามเจ้าของแถว (เมนูกลางของเชน) ───────────────────────
 * - เมนู/ตัวเลือก **ของเชน** → เขียนค่าตั้ง `soldOut` ของร้านที่กำลังทำงาน **เท่านั้น**
 *   (ของหมดที่ร้านหนึ่งต้องไม่หายจากทุกร้าน — แม้คนกดจะเป็นเจ้าของเชนก็ตาม)
 * - หมวด/กลุ่ม **ของเชน** → ไม่มีค่าตั้งต่อร้าน การปิดคือปิดทุกร้าน จึงต้องเป็น `canEditChainMenu`
 * - แถว **ของร้าน** → แก้คอลัมน์ของแถวตรง ๆ เหมือนเดิม
 *
 * ⚠ คอลัมน์ที่เก็บสถานะ **ไม่ใช่ชื่อเดียวกันทุกตาราง**: หมวด/เมนู/ตัวเลือก ใช้
 * `isAvailable` แต่กลุ่มตัวเลือกใช้ `isActive` (เพราะกลุ่มไม่ใช่ของที่ "ขายหมด" ได้
 * มันคือกฎการเลือกที่เปิด/ปิดใช้งาน) — ตรงนี้คือจุดที่ลืมแล้วจะแก้ผิดตารางเงียบ ๆ
 */
export async function setAvailability(
  staff: CurrentStaff,
  entity: MenuEntity,
  id: string,
  next: boolean,
): Promise<MenuAdminResult<{ available: boolean }>> {
  if (!canToggleMenuAvailability(staff.role)) {
    return { ok: false, errorKey: "error.cannot_edit_menu" as const };
  }

  if (!MENU_ENTITIES.includes(entity)) {
    return { ok: false, errorKey: "error.unknown_entity_edit" as const };
  }

  const found = await findEntity(staff.branch, entity, id);

  if (!found) {
    return { ok: false, errorKey: ENTITY_NOT_FOUND_KEY[entity] };
  }

  const perBranch = found.owner === "chain" && (entity === "menuItem" || entity === "modifier");

  if (found.owner === "chain" && !perBranch && !canEditChainMenu(staff.role)) {
    return CHAIN_DENIED;
  }

  const scope: MenuOwner = perBranch ? "branch" : found.owner;

  await prisma.$transaction(async (tx) => {
    let before = found.available;

    if (perBranch && entity === "menuItem") {
      const key = { menuItemId: id, branchId: staff.branchId };
      const setting = await tx.menuItemBranchSetting.findUnique({ where: { menuItemId_branchId: key } });
      before = !(setting?.soldOut ?? false);
      await tx.menuItemBranchSetting.upsert({
        where: { menuItemId_branchId: key },
        create: { ...key, soldOut: !next },
        update: { soldOut: !next },
      });
    } else if (perBranch && entity === "modifier") {
      const key = { modifierId: id, branchId: staff.branchId };
      const setting = await tx.modifierBranchSetting.findUnique({ where: { modifierId_branchId: key } });
      before = !(setting?.soldOut ?? false);
      await tx.modifierBranchSetting.upsert({
        where: { modifierId_branchId: key },
        create: { ...key, soldOut: !next },
        update: { soldOut: !next },
      });
    } else {
      switch (entity) {
        case "category":
          await tx.menuCategory.update({ where: { id }, data: { isAvailable: next } });
          break;
        case "menuItem":
          await tx.menuItem.update({ where: { id }, data: { isAvailable: next } });
          break;
        case "modifierGroup":
          await tx.modifierGroup.update({ where: { id }, data: { isActive: next } });
          break;
        case "modifier":
          await tx.modifier.update({ where: { id }, data: { isAvailable: next } });
          break;
      }
    }

    await writeAudit(tx, staff, `menu.${entity}.availability`, entity, id, {
      scope,
      name: found.name,
      before,
      after: next,
    });
  });

  await announceMenuChanged(staff, scope);

  return { ok: true, available: next };
}

/**
 * เจ้าของเชน "หยุดขายทุกร้าน" / "ขายต่อ" — เมนูหรือตัวเลือกของเชน
 *
 * คนละปุ่มกับของหมด (ของหมด = ร้านเดียว วันนี้) · ไม่มีเหตุผลให้ผู้จัดการร้านหนึ่ง
 * ปิดของทั้งเชนได้ จึงเป็น `canEditChainMenu` เท่านั้น
 */
export async function setChainStopped(
  staff: CurrentStaff,
  entity: "menuItem" | "modifier",
  id: string,
  stopped: boolean,
): Promise<MenuAdminResult> {
  if (!canEditChainMenu(staff.role)) {
    return CHAIN_DENIED;
  }

  const found = entity === "menuItem" || entity === "modifier" ? await findEntity(staff.branch, entity, id) : null;

  if (!found || found.owner !== "chain") {
    return { ok: false, errorKey: "error.not_chain_item" as const };
  }

  await prisma.$transaction(async (tx) => {
    if (entity === "menuItem") {
      await tx.menuItem.update({ where: { id }, data: { isAvailable: !stopped } });
    } else {
      await tx.modifier.update({ where: { id }, data: { isAvailable: !stopped } });
    }

    await writeAudit(tx, staff, `menu.${entity}.chain_stop`, entity, id, {
      scope: "chain",
      name: found.name,
      before: { stopped: !found.available },
      after: { stopped },
    });
  });

  await announceMenuChanged(staff, "chain");

  return { ok: true };
}

// ─────────────────────────────────────────────────────────────────────────────
// เรียงลำดับ
// ─────────────────────────────────────────────────────────────────────────────

/**
 * เลื่อนขึ้น/ลงทีละขั้น — ตั้งใจไม่ทำ drag-and-drop
 *
 * ปุ่มขึ้น/ลงทำงานได้แม้ JS ยังไม่โหลด ไม่ต้องมี client state และกดพลาดยาก
 * บนแท็บเล็ตที่มือเปียก ส่วน drag-and-drop ต้องมี pointer event + optimistic UI
 * ซึ่งเป็นความซับซ้อนที่ไม่ได้ซื้ออะไรเพิ่มสำหรับลิสต์หลักสิบแถว
 *
 * ── เรียงภายในเจ้าของเดียวกัน ────────────────────────────────────────────
 * ของเชนเรียงกับของเชน ของร้านเรียงกับของร้าน (หน้าจอแสดงของเชนก่อนเสมอ)
 * — ไม่งั้นผู้จัดการที่เลื่อนเมนูของร้านตัวเองจะไปเขียน sortOrder ของแถวเชนทับให้ทุกร้าน
 *
 * ── ทำไมต้องเขียน sortOrder ใหม่ทั้งชุด ไม่ใช่สลับค่าสองแถว ──────────────
 * `sortOrder` **ไม่มี unique constraint** และ seed ก็ไม่ได้การันตีว่าไม่ซ้ำ
 * ถ้าสองแถวบังเอิญมีค่าเท่ากันแล้วเราแค่ "สลับค่า" ผลลัพธ์คือไม่มีอะไรขยับเลย
 * แล้วปุ่มจะดูเหมือนเสียโดยไม่มี error — จึงเรียงด้วย `[sortOrder, id]` ให้ได้
 * ลำดับที่แน่นอนก่อน สลับตำแหน่งในอาเรย์ แล้วเขียนเลขใหม่ให้ทุกแถวที่เปลี่ยน
 * (เท่ากับล้างค่าซ้ำทิ้งไปในตัว)
 */
export async function moveSortOrder(
  staff: CurrentStaff,
  entity: MenuEntity,
  id: string,
  direction: "up" | "down",
): Promise<MenuAdminResult> {
  if (!canEditMenu(staff.role)) {
    return { ok: false, errorKey: "error.cannot_reorder_menu" as const };
  }

  const found = MENU_ENTITIES.includes(entity) ? await findEntity(staff.branch, entity, id) : null;

  if (!found) {
    return { ok: false, errorKey: ENTITY_NOT_FOUND_KEY[entity] ?? "error.unknown_entity_edit" };
  }

  if (!canEditOwner(staff, found.owner)) {
    return CHAIN_DENIED;
  }

  const siblings = await loadSiblings(staff.branch, found.owner, entity, id);

  if (!siblings) {
    return { ok: false, errorKey: ENTITY_NOT_FOUND_KEY[entity] };
  }

  const index = siblings.findIndex((row) => row.id === id);
  const target = direction === "up" ? index - 1 : index + 1;

  if (target < 0 || target >= siblings.length) {
    // อยู่บนสุด/ล่างสุดอยู่แล้ว — ไม่ใช่ error ที่ต้องขึ้นหน้าจอสีแดง
    return { ok: true };
  }

  const reordered = [...siblings];
  [reordered[index], reordered[target]] = [reordered[target], reordered[index]];

  await prisma.$transaction(async (tx) => {
    for (const [position, row] of reordered.entries()) {
      const nextSortOrder = position + 1;

      if (row.sortOrder === nextSortOrder) {
        continue;
      }

      await updateSortOrder(tx, entity, row.id, nextSortOrder);
    }

    await writeAudit(tx, staff, `menu.${entity}.reorder`, entity, id, {
      scope: found.owner,
      direction,
      from: index + 1,
      to: target + 1,
    });
  });

  await announceMenuChanged(staff, found.owner);

  return { ok: true };
}

// ─────────────────────────────────────────────────────────────────────────────
// สร้าง / แก้
// ─────────────────────────────────────────────────────────────────────────────

/**
 * `owner` ใช้ตอนสร้างเท่านั้น (ไม่ส่ง = ของร้าน) · แก้ของเดิมอ่านเจ้าของจากแถว — เปลี่ยนเจ้าของไม่ได้
 * (ย้ายเมนูร้านขึ้นเชนต้องคิดเรื่องค่าตั้ง/ราคาคนละสกุล — ยังไม่มีเหตุให้ทำ)
 */
export async function upsertCategory(
  staff: CurrentStaff,
  input: { id: string | null; name: string; owner?: MenuOwner; translations?: TranslationPatch | null },
): Promise<MenuAdminResult<{ id: string }>> {
  if (!canEditMenu(staff.role)) {
    return { ok: false, errorKey: "error.cannot_edit_category" as const };
  }

  const name = input.name.trim();

  if (name.length < 1) {
    return { ok: false, errorKey: "error.category_name_required" as const };
  }

  const existing = input.id
    ? await prisma.menuCategory.findFirst({ where: { id: input.id, ...menuScopeFor(staff.branch) } })
    : null;

  if (input.id && !existing) {
    return { ok: false, errorKey: "error.category_not_found" as const };
  }

  const owner = existing ? ownerOf(existing) : (input.owner ?? "branch");

  if (!canEditOwner(staff, owner)) {
    return CHAIN_DENIED;
  }

  const id = await prisma.$transaction(async (tx) => {
    if (existing) {
      await tx.menuCategory.update({
        where: { id: existing.id },
        data: { name, ...translationsData(existing, input.translations) },
      });

      await writeAudit(tx, staff, "menu.category.update", "category", existing.id, {
        scope: owner,
        before: { name: existing.name },
        after: { name },
      });

      return existing.id;
    }

    const created = await tx.menuCategory.create({
      data: {
        ...ownerData(staff, owner),
        name,
        ...translationsData(null, input.translations),
        sortOrder: await nextSortOrder(tx, "category", staff.branch, owner, null),
      },
    });

    await writeAudit(tx, staff, "menu.category.create", "category", created.id, { scope: owner, name });

    return created.id;
  });

  await announceMenuChanged(staff, owner);

  return { ok: true, id };
}

export async function upsertMenuItem(
  staff: CurrentStaff,
  input: {
    id: string | null;
    name: string;
    description: string | null;
    categoryId: string;
    stationCode: string | null;
    imageUrl: string | null;
    basePriceText: string;
    owner?: MenuOwner;
    translations?: TranslationPatch | null;
  },
): Promise<MenuAdminResult<{ id: string }>> {
  if (!canEditMenu(staff.role)) {
    return { ok: false, errorKey: "error.cannot_edit_item" as const };
  }

  const existing = input.id
    ? await prisma.menuItem.findFirst({ where: { id: input.id, ...menuScopeFor(staff.branch) } })
    : null;

  if (input.id && !existing) {
    return { ok: false, errorKey: "error.item_not_found" as const };
  }

  const owner = existing ? ownerOf(existing) : (input.owner ?? "branch");

  if (!canEditOwner(staff, owner)) {
    return CHAIN_DENIED;
  }

  const name = input.name.trim();

  if (name.length < 1) {
    return { ok: false, errorKey: "error.item_name_required" as const };
  }

  /**
   * ราคาเป็นข้อความที่พนักงานพิมพ์ ("120" / "120.50") แปลงฝั่ง server ที่นี่เท่านั้น
   * — ห้ามให้ client แปลงมาให้ (กฎเดียวกับตอนรับเงินในบทที่ 11) และ
   * `parseMoneyInput()` รับเลขติดลบได้ จึงต้องกันเองว่าราคาเมนูติดลบไม่ได้
   * · สกุลขึ้นกับเจ้าของแถว: ราคาเชนอยู่ในสกุลของเชน ราคาเมนูร้านอยู่ในสกุลของร้าน
   */
  const basePrice = parseMoneyInput(input.basePriceText, await priceCurrency(staff, owner));

  if (basePrice === null) {
    return { ok: false, errorKey: "error.price_invalid" as const };
  }

  if (basePrice < 0) {
    return { ok: false, errorKey: "error.price_negative" as const };
  }

  if (input.imageUrl !== null && !isUsableImageUrl(input.imageUrl)) {
    return { ok: false, errorKey: "error.image_url_invalid" as const };
  }

  const category = await prisma.menuCategory.findFirst({
    where: { id: input.categoryId, ...menuScopeFor(staff.branch) },
    select: { id: true, branchId: true },
  });

  if (!category) {
    return { ok: false, errorKey: "error.category_required" as const };
  }

  // เมนูเชนในหมวดของร้านหนึ่ง = ร้านอื่นมองไม่เห็นหมวด แต่เห็นเมนู → เมนูลอยไม่มีบ้าน
  if (owner === "chain" && category.branchId !== null) {
    return { ok: false, errorKey: "error.chain_item_needs_chain_category" as const };
  }

  /**
   * รหัสสถานีต้องเป็นสถานีที่เปิดอยู่ในร้านที่กำลังทำงาน (ตัวเลือกบนฟอร์มมาจากที่นี่)
   * ร้านอื่นที่ไม่มีรหัสนี้จะเห็นเมนูเป็น "ไม่มีสถานีครัว" และขายไม่ได้ — ไม่ใช่ส่งผิดครัว
   */
  const stationCode = input.stationCode?.trim().toUpperCase() || null;

  if (stationCode) {
    const station = await prisma.station.findFirst({
      where: { branchId: staff.branchId, code: stationCode, isActive: true },
      select: { id: true },
    });

    if (!station) {
      return { ok: false, errorKey: "error.station_not_found" as const };
    }
  }

  const data = {
    name,
    description: input.description,
    categoryId: input.categoryId,
    stationCode,
    imageUrl: input.imageUrl,
    basePrice,
    ...translationsData(existing, input.translations),
  };

  const id = await prisma.$transaction(async (tx) => {
    if (existing) {
      await tx.menuItem.update({ where: { id: existing.id }, data });

      /**
       * เก็บ "ราคาก่อน-หลัง" เสมอ แม้ราคาจะไม่เปลี่ยนก็ตาม
       * เพราะสิ่งที่ต้องตอบให้ได้ย้อนหลังคือ "ราคาช่วงนั้นเป็นเท่าไหร่" ไม่ใช่แค่
       * "ครั้งไหนที่มีการเปลี่ยน" — การขึ้นราคาแล้วลดกลับภายในสิบนาทีจะเห็นเป็น
       * สองแถวที่อ่านเรียงกันได้ทันที (เคสโกงที่เล่มยกไว้ในบทที่ 13)
       */
      await writeAudit(tx, staff, "menu.menuItem.update", "menuItem", existing.id, {
        scope: owner,
        before: {
          name: existing.name,
          basePrice: existing.basePrice,
          categoryId: existing.categoryId,
          stationCode: existing.stationCode,
        },
        after: {
          name,
          basePrice,
          categoryId: input.categoryId,
          stationCode,
        },
      });

      return existing.id;
    }

    const created = await tx.menuItem.create({
      data: {
        ...data,
        ...ownerData(staff, owner),
        sortOrder: await nextSortOrder(tx, "menuItem", staff.branch, owner, input.categoryId),
      },
    });

    await writeAudit(tx, staff, "menu.menuItem.create", "menuItem", created.id, {
      scope: owner,
      name,
      basePrice,
      categoryId: input.categoryId,
    });

    return created.id;
  });

  await announceMenuChanged(staff, owner);

  return { ok: true, id };
}

/**
 * ตั้งค่า "ของร้านนี้" ให้เมนูของเชน — ขายไหม · ราคาของร้าน (ว่าง = ใช้ราคาเชน)
 *
 * เขียนด้วย `staff.branchId` เสมอ (ไม่รับ branchId จากฟอร์ม) — ผู้จัดการ Q7 ตั้งราคาของ HQ ไม่ได้
 * ราคาอ่านด้วยสกุลของร้าน · ของหมดไม่ได้อยู่ที่นี่ (ปุ่มของหมดใช้ setAvailability)
 */
export async function setMenuItemBranchSetting(
  staff: CurrentStaff,
  menuItemId: string,
  input: { offered: boolean; priceText: string },
): Promise<MenuAdminResult> {
  if (!canEditMenu(staff.role)) {
    return { ok: false, errorKey: "error.cannot_edit_item" as const };
  }

  const item = await prisma.menuItem.findFirst({
    where: { id: menuItemId, ...menuScopeFor(staff.branch) },
    select: {
      id: true,
      name: true,
      branchId: true,
      branchSettings: { where: { branchId: staff.branchId } },
    },
  });

  if (!item) {
    return { ok: false, errorKey: "error.item_not_found" as const };
  }

  // เมนูของร้านมีราคา/สถานะของตัวเองอยู่แล้ว — ค่าตั้งมีไว้ทับของเชนเท่านั้น
  if (item.branchId !== null) {
    return { ok: false, errorKey: "error.not_chain_item" as const };
  }

  const parsed = parseBranchPrice(input.priceText, staff.branch.currency, false);

  if (!parsed.ok) {
    return parsed;
  }

  const before = item.branchSettings[0] ?? null;

  await prisma.$transaction(async (tx) => {
    await tx.menuItemBranchSetting.upsert({
      where: { menuItemId_branchId: { menuItemId: item.id, branchId: staff.branchId } },
      create: { menuItemId: item.id, branchId: staff.branchId, offered: input.offered, price: parsed.price },
      update: { offered: input.offered, price: parsed.price },
    });

    await writeAudit(tx, staff, "menu.menuItem.branch_setting", "menuItem", item.id, {
      scope: "branch",
      name: item.name,
      before: { offered: before?.offered ?? true, price: before?.price ?? null },
      after: { offered: input.offered, price: parsed.price },
    });
  });

  await announceMenuChanged(staff, "branch");

  return { ok: true };
}

/** ราคาของร้านให้ตัวเลือกของเชน (ติดลบได้เหมือน priceDelta · ว่าง = ใช้ของเชน) */
export async function setModifierBranchPrice(
  staff: CurrentStaff,
  modifierId: string,
  priceText: string,
): Promise<MenuAdminResult> {
  if (!canEditMenu(staff.role)) {
    return { ok: false, errorKey: "error.cannot_edit_modifier_group" as const };
  }

  const modifier = await prisma.modifier.findFirst({
    where: { id: modifierId, ...menuScopeFor(staff.branch) },
    select: {
      id: true,
      name: true,
      branchId: true,
      branchSettings: { where: { branchId: staff.branchId } },
    },
  });

  if (!modifier) {
    return { ok: false, errorKey: "error.entity_not_found.modifier" as const };
  }

  if (modifier.branchId !== null) {
    return { ok: false, errorKey: "error.not_chain_item" as const };
  }

  const parsed = parseBranchPrice(priceText, staff.branch.currency, true);

  if (!parsed.ok) {
    return parsed;
  }

  const before = modifier.branchSettings[0]?.price ?? null;

  await prisma.$transaction(async (tx) => {
    await tx.modifierBranchSetting.upsert({
      where: { modifierId_branchId: { modifierId: modifier.id, branchId: staff.branchId } },
      create: { modifierId: modifier.id, branchId: staff.branchId, price: parsed.price },
      update: { price: parsed.price },
    });

    await writeAudit(tx, staff, "menu.modifier.branch_setting", "modifier", modifier.id, {
      scope: "branch",
      name: modifier.name,
      before: { price: before },
      after: { price: parsed.price },
    });
  });

  await announceMenuChanged(staff, "branch");

  return { ok: true };
}

/** ข้อความราคาของร้าน → จำนวนเต็ม · ว่าง = null (ใช้ของเชน) */
function parseBranchPrice(
  text: string,
  currency: Currency,
  allowNegative: boolean,
): { ok: true; price: number | null } | { ok: false; errorKey: MessageKey } {
  const trimmed = text.trim();

  if (trimmed === "") {
    return { ok: true, price: null };
  }

  const price = parseMoneyInput(trimmed, currency);

  if (price === null) {
    return { ok: false, errorKey: "error.price_invalid" };
  }

  if (!allowNegative && price < 0) {
    return { ok: false, errorKey: "error.price_negative" };
  }

  return { ok: true, price };
}

/**
 * ผูก/ถอดกลุ่มตัวเลือกของเมนูหนึ่งรายการ — รับมา "ทั้งชุด" ไม่ใช่ทีละกลุ่ม
 *
 * ทำแบบลบทิ้งแล้วสร้างใหม่ทั้งชุดในทรานแซกชันเดียว เพราะตารางกลางมี `sortOrder`
 * ที่เป็นค่าเฉพาะคู่เมนู-กลุ่ม การอัปเดตทีละแถวจะต้องคิดว่าลำดับที่เหลือเลื่อนยังไง
 * ส่วนแบบนี้ลำดับคือลำดับที่ติ๊กมาบนฟอร์มตรง ๆ อ่านง่ายกว่าและไม่มีสถานะกลางที่ผิด
 *
 * เมนูเชนผูกได้เฉพาะกลุ่มของเชน — กลุ่มของร้านหนึ่งร้านอื่นมองไม่เห็น
 * (ตัว resolve ไม่กรองกลุ่มด้วยขอบเขต ความถูกต้องจึงมาจากด่านนี้)
 */
export async function setMenuItemModifierGroups(
  staff: CurrentStaff,
  menuItemId: string,
  groupIds: string[],
): Promise<MenuAdminResult> {
  if (!canEditMenu(staff.role)) {
    return { ok: false, errorKey: "error.cannot_edit_item" as const };
  }

  const item = await prisma.menuItem.findFirst({
    where: { id: menuItemId, ...menuScopeFor(staff.branch) },
    select: { id: true, name: true, branchId: true },
  });

  if (!item) {
    return { ok: false, errorKey: "error.item_not_found" as const };
  }

  const owner = ownerOf(item);

  if (!canEditOwner(staff, owner)) {
    return CHAIN_DENIED;
  }

  // ตัด id ซ้ำทิ้ง แล้วยืนยันว่าทุกกลุ่มอยู่ในขอบเขตจริง (ฟอร์มยิงตรงมาได้)
  const wanted = [...new Set(groupIds)];
  const groups = await prisma.modifierGroup.findMany({
    where: {
      id: { in: wanted },
      ...(owner === "chain" ? ownerScope(staff.branch, "chain") : menuScopeFor(staff.branch)),
    },
    select: { id: true },
  });

  if (groups.length !== wanted.length) {
    return { ok: false, errorKey: "error.modifier_groups_foreign" as const };
  }

  await prisma.$transaction(async (tx) => {
    await tx.menuItemModifierGroup.deleteMany({ where: { menuItemId } });

    if (wanted.length > 0) {
      await tx.menuItemModifierGroup.createMany({
        data: wanted.map((modifierGroupId, index) => ({
          menuItemId,
          modifierGroupId,
          sortOrder: index + 1,
        })),
      });
    }

    await writeAudit(tx, staff, "menu.menuItem.groups", "menuItem", menuItemId, {
      scope: owner,
      name: item.name,
      modifierGroupIds: wanted,
    });
  });

  await announceMenuChanged(staff, owner);

  return { ok: true };
}

export async function upsertModifierGroup(
  staff: CurrentStaff,
  input: {
    id: string | null;
    name: string;
    required: boolean;
    minSelect: number;
    maxSelect: number;
    modifiers: { id: string | null; name: string; priceDeltaText: string; translations?: TranslationPatch | null }[];
    owner?: MenuOwner;
    translations?: TranslationPatch | null;
  },
): Promise<MenuAdminResult<{ id: string }>> {
  if (!canEditMenu(staff.role)) {
    return { ok: false, errorKey: "error.cannot_edit_modifier_group" as const };
  }

  const existing = input.id
    ? await prisma.modifierGroup.findFirst({
        where: { id: input.id, ...menuScopeFor(staff.branch) },
        include: { modifiers: true },
      })
    : null;

  if (input.id && !existing) {
    return { ok: false, errorKey: "error.modifier_group_not_found" as const };
  }

  const owner = existing ? ownerOf(existing) : (input.owner ?? "branch");

  if (!canEditOwner(staff, owner)) {
    return CHAIN_DENIED;
  }

  const name = input.name.trim();

  if (name.length < 1) {
    return { ok: false, errorKey: "error.modifier_group_name_required" as const };
  }

  // แถวที่เว้นชื่อไว้ว่างถือว่าไม่ได้ตั้งใจเพิ่ม (ฟอร์มมีช่องว่างรอไว้ให้กรอกเสมอ)
  const rows = input.modifiers.filter((modifier) => modifier.name.trim() !== "");

  if (rows.length === 0) {
    return { ok: false, errorKey: "error.group_needs_option" as const };
  }

  const currency = await priceCurrency(staff, owner);
  const parsed: {
    id: string | null;
    name: string;
    priceDelta: number;
    translations: TranslationPatch | null | undefined;
  }[] = [];

  for (const row of rows) {
    const priceDelta = parseMoneyInput(row.priceDeltaText.trim() || "0", currency);

    if (priceDelta === null) {
      return {
        ok: false,
        errorKey: "error.modifier_price_delta_invalid" as const,
        params: { name: row.name.trim() },
      };
    }

    parsed.push({ id: row.id, name: row.name.trim(), priceDelta, translations: row.translations });
  }

  const validation = validateSelectionRules({
    required: input.required,
    minSelect: input.minSelect,
    maxSelect: input.maxSelect,
    optionCount: parsed.length,
  });

  if (validation) {
    return { ok: false, errorKey: validation.errorKey, params: validation.params };
  }

  const id = await prisma.$transaction(async (tx) => {
    const groupData = {
      name,
      required: input.required,
      minSelect: input.minSelect,
      maxSelect: input.maxSelect,
      ...translationsData(existing, input.translations),
    };

    const groupId = existing
      ? (await tx.modifierGroup.update({ where: { id: existing.id }, data: groupData })).id
      : (
          await tx.modifierGroup.create({
            data: {
              ...groupData,
              ...ownerData(staff, owner),
              sortOrder: await nextSortOrder(tx, "modifierGroup", staff.branch, owner, null),
            },
          })
        ).id;

    const keptIds: string[] = [];

    for (const [index, row] of parsed.entries()) {
      const current = existing?.modifiers.find((modifier) => modifier.id === row.id);

      if (current) {
        await tx.modifier.update({
          where: { id: current.id },
          data: {
            name: row.name,
            priceDelta: row.priceDelta,
            sortOrder: index + 1,
            ...translationsData(current, row.translations),
          },
        });
        keptIds.push(current.id);
        continue;
      }

      // ตัวเลือกมีเจ้าของเดียวกับกลุ่มของมันเสมอ
      const created = await tx.modifier.create({
        data: {
          ...ownerData(staff, owner),
          modifierGroupId: groupId,
          name: row.name,
          priceDelta: row.priceDelta,
          sortOrder: index + 1,
          ...translationsData(null, row.translations),
        },
      });
      keptIds.push(created.id);
    }

    /**
     * ตัวเลือกที่ถูกลบออกจากฟอร์ม — **ปิดขายแทนการลบจริงเสมอ**
     *
     * เพราะ `OrderItemModifier` อ้าง `Modifier` ด้วย `onDelete: Restrict`
     * ถ้าลบตัวที่เคยถูกสั่ง Postgres จะโยน FK error ออกมากลางการบันทึกฟอร์ม
     * แล้วงานที่เหลือทั้งชุดจะ rollback ทิ้งโดยพนักงานไม่รู้ว่าเพราะอะไร
     * — การลบจริงมีทางเดียวคือปุ่มลบของตัวมันเอง ซึ่งเช็คก่อนว่าเคยถูกสั่งไหม
     */
    const removed = (existing?.modifiers ?? []).filter(
      (modifier) => !keptIds.includes(modifier.id),
    );

    for (const modifier of removed) {
      await tx.modifier.update({ where: { id: modifier.id }, data: { isAvailable: false } });
    }

    await writeAudit(
      tx,
      staff,
      existing ? "menu.modifierGroup.update" : "menu.modifierGroup.create",
      "modifierGroup",
      groupId,
      {
        scope: owner,
        name,
        required: input.required,
        minSelect: input.minSelect,
        maxSelect: input.maxSelect,
        before: existing
          ? existing.modifiers.map((modifier) => ({
              name: modifier.name,
              priceDelta: modifier.priceDelta,
            }))
          : null,
        after: parsed.map((row) => ({ name: row.name, priceDelta: row.priceDelta })),
        deactivated: removed.map((modifier) => modifier.name),
      },
    );

    return groupId;
  });

  await announceMenuChanged(staff, owner);

  return { ok: true, id };
}

/**
 * กฎการเลือกที่ต้องกันไว้ฝั่ง server เสมอ (ฟอร์มยิงตรงด้วย POST ได้)
 *
 * ข้อที่สำคัญที่สุดคือข้อสุดท้าย: `minSelect` มากกว่าจำนวนตัวเลือกที่มีจริง
 * = ลูกค้าจะติดอยู่หน้าเลือกตัวเลือกโดยกด "ใส่ตะกร้า" ไม่ผ่านตลอดกาล
 * **และมันพังที่หน้าลูกค้า ไม่ใช่ที่หน้าที่กดแก้** จึงไม่มีใครรู้จนกว่าจะมีคนบ่น
 */
function validateSelectionRules(input: {
  required: boolean;
  minSelect: number;
  maxSelect: number;
  optionCount: number;
}): MenuFailure | null {
  const { required, minSelect, maxSelect, optionCount } = input;

  if (!Number.isInteger(minSelect) || !Number.isInteger(maxSelect)) {
    return { errorKey: "error.selection_counts_integer" as const };
  }

  if (minSelect < 0) {
    return { errorKey: "error.selection_min_negative" as const };
  }

  if (maxSelect < 1) {
    return { errorKey: "error.selection_max_min1" as const };
  }

  if (maxSelect < minSelect) {
    return { errorKey: "error.selection_max_lt_min" as const };
  }

  if (required && minSelect < 1) {
    return { errorKey: "error.selection_required_min1" as const };
  }

  if (minSelect > optionCount) {
    return {
      errorKey: "error.selection_min_gt_options" as const,
      params: { min: minSelect, count: optionCount },
    };
  }

  return null;
}

// ─────────────────────────────────────────────────────────────────────────────
// ลบ
// ─────────────────────────────────────────────────────────────────────────────

/**
 * ลบจริง — ทำได้เฉพาะของที่ "ยังไม่เคยถูกใช้" เท่านั้น
 *
 * ── ทำไมไม่ห้ามลบไปเลยทั้งหมด ────────────────────────────────────────────
 * เมนูที่พิมพ์ชื่อผิดหรือสร้างไว้ทดลอง ถ้าลบไม่ได้เลยจะค้างอยู่ในลิสต์ตลอดกาล
 * แล้วหลังร้านจะรกจนคนเลิกใช้ — ของที่ไม่มีประวัติผูกอยู่ ลบได้และควรลบได้
 *
 * ── ทำไมไม่ปล่อยให้ DB เป็นคนห้าม ───────────────────────────────────────
 * `onDelete: Restrict` ห้ามอยู่แล้วจริง แต่สิ่งที่พนักงานจะเห็นคือ FK error
 * ภาษาอังกฤษดิบ ๆ ที่อ่านไม่รู้เรื่องและไม่ได้บอกว่าต้องทำอะไรต่อ การเช็คเองก่อน
 * ทำให้ตอบได้ว่า "เมนูนี้เคยถูกสั่งแล้ว ใช้ปิดขายแทน" ซึ่งเป็นคำตอบที่ทำต่อได้
 * (ของเชนนับการสั่งจากทุกร้าน — `reasonCannotDelete` ไม่กรองร้านโดยตั้งใจ)
 */
export async function deleteMenuEntity(
  staff: CurrentStaff,
  entity: MenuEntity,
  id: string,
): Promise<MenuAdminResult> {
  if (!canEditMenu(staff.role)) {
    return { ok: false, errorKey: "error.cannot_delete" as const };
  }

  if (!MENU_ENTITIES.includes(entity)) {
    return { ok: false, errorKey: "error.unknown_entity_delete" as const };
  }

  const found = await findEntity(staff.branch, entity, id);

  if (!found) {
    return { ok: false, errorKey: ENTITY_NOT_FOUND_KEY[entity] };
  }

  if (!canEditOwner(staff, found.owner)) {
    return CHAIN_DENIED;
  }

  const blocked = await reasonCannotDelete(entity, id);

  if (blocked) {
    return { ok: false, errorKey: blocked.errorKey, params: blocked.params };
  }

  await prisma.$transaction(async (tx) => {
    // เขียน log ก่อนลบ เพราะหลังลบแล้วจะอ่านชื่อ/ราคามาเก็บไม่ได้อีก
    await writeAudit(tx, staff, `menu.${entity}.delete`, entity, id, { scope: found.owner, name: found.name });

    switch (entity) {
      case "category":
        await tx.menuCategory.delete({ where: { id } });
        break;
      case "menuItem":
        // ตารางกลางเป็น Cascade อยู่แล้ว แต่ลบเองก่อนให้ชัดว่าตั้งใจ ไม่ใช่บังเอิญรอด
        await tx.menuItemModifierGroup.deleteMany({ where: { menuItemId: id } });
        await tx.menuItem.delete({ where: { id } });
        break;
      case "modifierGroup":
        await tx.menuItemModifierGroup.deleteMany({ where: { modifierGroupId: id } });
        await tx.modifierGroup.delete({ where: { id } });
        break;
      case "modifier":
        await tx.modifier.delete({ where: { id } });
        break;
    }
  });

  await announceMenuChanged(staff, found.owner);

  return { ok: true };
}

/** คืนข้อความเหตุผลถ้าลบไม่ได้ · คืน null ถ้าลบได้ */
async function reasonCannotDelete(entity: MenuEntity, id: string): Promise<MenuFailure | null> {
  switch (entity) {
    case "category": {
      const items = await prisma.menuItem.count({ where: { categoryId: id } });

      return items > 0
        ? {
            errorKey: countKey("error.delete_category_has_items", items),
            params: { count: items },
          }
        : null;
    }

    case "menuItem": {
      const ordered = await prisma.orderItem.count({ where: { menuItemId: id } });

      return ordered > 0
        ? {
            errorKey: countKey("error.delete_item_ordered", ordered),
            params: { count: ordered },
          }
        : null;
    }

    case "modifierGroup": {
      const linked = await prisma.menuItemModifierGroup.count({ where: { modifierGroupId: id } });

      if (linked > 0) {
        return {
          errorKey: countKey("error.delete_group_linked", linked),
          params: { count: linked },
        };
      }

      // ลบกลุ่ม = ตัวเลือกข้างในถูก Cascade ตามไปด้วย จึงต้องเช็คแทนมันทั้งกลุ่ม
      const ordered = await prisma.orderItemModifier.count({
        where: { modifier: { modifierGroupId: id } },
      });

      return ordered > 0 ? { errorKey: "error.delete_group_options_ordered" as const } : null;
    }

    case "modifier": {
      const ordered = await prisma.orderItemModifier.count({ where: { modifierId: id } });

      return ordered > 0
        ? {
            errorKey: countKey("error.delete_modifier_ordered", ordered),
            params: { count: ordered },
          }
        : null;
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// ตัวช่วยภายใน
// ─────────────────────────────────────────────────────────────────────────────

/** อ่านแถวคร่าว ๆ พร้อมยืนยันว่าร้านนี้มองเห็น — คืน null เมื่อไม่ใช่ */
async function findEntity(
  branch: MenuBranch,
  entity: MenuEntity,
  id: string,
): Promise<{ name: string; available: boolean; owner: MenuOwner } | null> {
  const where = { id, ...menuScopeFor(branch) };

  switch (entity) {
    case "category": {
      const row = await prisma.menuCategory.findFirst({
        where,
        select: { name: true, isAvailable: true, branchId: true },
      });
      return row ? { name: row.name, available: row.isAvailable, owner: ownerOf(row) } : null;
    }
    case "menuItem": {
      const row = await prisma.menuItem.findFirst({
        where,
        select: { name: true, isAvailable: true, branchId: true },
      });
      return row ? { name: row.name, available: row.isAvailable, owner: ownerOf(row) } : null;
    }
    case "modifierGroup": {
      const row = await prisma.modifierGroup.findFirst({
        where,
        select: { name: true, isActive: true, branchId: true },
      });
      // กลุ่มใช้คอลัมน์ isActive ไม่ใช่ isAvailable — แปลงให้เป็นคำเดียวกันตรงนี้
      return row ? { name: row.name, available: row.isActive, owner: ownerOf(row) } : null;
    }
    case "modifier": {
      const row = await prisma.modifier.findFirst({
        where,
        select: { name: true, isAvailable: true, branchId: true },
      });
      return row ? { name: row.name, available: row.isAvailable, owner: ownerOf(row) } : null;
    }
  }
}

/** เพื่อนบ้านที่อยู่ในลิสต์เดียวกัน (เจ้าของเดียวกัน) เรียงตามที่หน้าจอแสดงจริง */
async function loadSiblings(
  branch: MenuBranch,
  owner: MenuOwner,
  entity: MenuEntity,
  id: string,
): Promise<{ id: string; sortOrder: number }[] | null> {
  const scope = ownerScope(branch, owner);
  const order = [{ sortOrder: "asc" as const }, { id: "asc" as const }];
  const select = { id: true, sortOrder: true };

  switch (entity) {
    case "category":
      return prisma.menuCategory.findMany({ where: scope, orderBy: order, select });

    case "menuItem": {
      const item = await prisma.menuItem.findFirst({ where: { id, ...scope }, select: { categoryId: true } });

      if (!item) {
        return null;
      }

      // เมนูเรียงกัน "ภายในหมวดของตัวเอง" เท่านั้น การเลื่อนจึงไม่ข้ามหมวด
      return prisma.menuItem.findMany({
        where: { ...scope, categoryId: item.categoryId },
        orderBy: order,
        select,
      });
    }

    case "modifierGroup":
      return prisma.modifierGroup.findMany({ where: scope, orderBy: order, select });

    case "modifier": {
      const modifier = await prisma.modifier.findFirst({
        where: { id, ...scope },
        select: { modifierGroupId: true },
      });

      if (!modifier) {
        return null;
      }

      return prisma.modifier.findMany({
        where: { ...scope, modifierGroupId: modifier.modifierGroupId },
        orderBy: order,
        select,
      });
    }
  }
}

async function updateSortOrder(
  tx: Prisma.TransactionClient,
  entity: MenuEntity,
  id: string,
  sortOrder: number,
): Promise<void> {
  switch (entity) {
    case "category":
      await tx.menuCategory.update({ where: { id }, data: { sortOrder } });
      return;
    case "menuItem":
      await tx.menuItem.update({ where: { id }, data: { sortOrder } });
      return;
    case "modifierGroup":
      await tx.modifierGroup.update({ where: { id }, data: { sortOrder } });
      return;
    case "modifier":
      await tx.modifier.update({ where: { id }, data: { sortOrder } });
      return;
  }
}

/** ของใหม่ไปต่อท้ายลิสต์ของเจ้าของเดียวกันเสมอ — คนเพิ่มเมนูคาดหวังให้มันอยู่ล่างสุด */
async function nextSortOrder(
  tx: Prisma.TransactionClient,
  entity: "category" | "menuItem" | "modifierGroup",
  branch: MenuBranch,
  owner: MenuOwner,
  categoryId: string | null,
): Promise<number> {
  const scope = ownerScope(branch, owner);
  const last =
    entity === "category"
      ? await tx.menuCategory.findFirst({
          where: scope,
          orderBy: { sortOrder: "desc" },
          select: { sortOrder: true },
        })
      : entity === "menuItem"
        ? await tx.menuItem.findFirst({
            where: { ...scope, categoryId: categoryId ?? undefined },
            orderBy: { sortOrder: "desc" },
            select: { sortOrder: true },
          })
        : await tx.modifierGroup.findFirst({
            where: scope,
            orderBy: { sortOrder: "desc" },
            select: { sortOrder: true },
          });

  return (last?.sortOrder ?? 0) + 1;
}

/**
 * ลิงก์รูปที่ใช้ได้จริงกับ `next/image`
 *
 * ยอมรับแค่ https:// (โดเมนภายนอก) หรือขึ้นต้นด้วย / (ไฟล์ใน public/)
 * — http:// ธรรมดาถูกตัดทิ้งเพราะหน้าลูกค้าเสิร์ฟผ่าน https แล้วเบราว์เซอร์จะบล็อก
 * mixed content ทำให้รูปหายเงียบ ๆ โดยไม่มี error ให้เห็นบนหน้าจอ
 */
function isUsableImageUrl(url: string): boolean {
  return url.startsWith("https://") || url.startsWith("/");
}

/**
 * เขียน AuditLog — ต้องเรียกในทรานแซกชันเดียวกับการแก้เสมอ
 *
 * `AuditLog.branchId` เป็น required → การแก้ของเชนลงที่ร้านที่คนแก้กำลังทำงานอยู่
 * และบอกขอบเขตจริงใน `metadata.scope` (ผู้เรียกใส่เอง)
 */
async function writeAudit(
  tx: Prisma.TransactionClient,
  staff: CurrentStaff,
  action: string,
  entity: MenuEntity,
  entityId: string,
  metadata: Prisma.InputJsonObject & { scope: MenuOwner },
): Promise<void> {
  await tx.auditLog.create({
    data: {
      branchId: staff.branchId,
      staffId: staff.id,
      action,
      entityType: entity,
      entityId,
      metadata,
    },
  });
}

/**
 * บอกทุกจอว่าเมนูเปลี่ยน — เรียกหลัง commit เท่านั้น
 *
 * ของเชนเปลี่ยน = ทุกร้านในเชนต้องโหลดใหม่ · ของร้าน/ค่าตั้งร้าน = ร้านเดียว
 * `tableId: null` เพราะเป็นเรื่องระดับร้าน และ event ชนิดนี้อยู่ในรายชื่อ
 * `CUSTOMER_BROADCAST_EVENTS` จึงถูกส่งถึงมือถือลูกค้าทุกโต๊ะด้วย
 * (event อื่นที่ tableId เป็น null จะไม่ถึงลูกค้า — ดู lib/realtime-events.ts)
 */
export async function announceMenuChanged(staff: CurrentStaff, scope: MenuOwner): Promise<void> {
  const branchIds =
    scope === "chain"
      ? (
          await prisma.branch.findMany({
            where: { tenantId: staff.branch.tenantId },
            select: { id: true },
          })
        ).map((branch) => branch.id)
      : [staff.branchId];

  for (const branchId of branchIds) {
    await publishRealtimeEvent({
      v: REALTIME_EVENT_VERSION,
      type: "menu.changed",
      branchId,
      tableId: null,
      at: Date.now(),
    });
  }
}
