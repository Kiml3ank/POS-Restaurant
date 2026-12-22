import "dotenv/config";

import { canEditChainMenu } from "@/lib/rbac";
import { addToCart } from "@/lib/server/cart";
import { prisma } from "@/lib/server/db";
import { getCustomerMenu, getCustomerMenuItem } from "@/lib/server/menu";
import {
  moveSortOrder,
  setAvailability,
  setChainStopped,
  setMenuItemBranchSetting,
  setMenuItemModifierGroups,
  upsertCategory,
  upsertMenuItem,
  upsertModifierGroup,
} from "@/lib/server/menu-admin";
import { resolveBranchMenu, resolveBranchMenuItem } from "@/lib/server/menu-resolve";
import type { MenuBranch } from "@/lib/server/menu-scope";
import { stopRealtime, subscribeToBranch } from "@/lib/server/realtime";
import { deleteStation, upsertStation } from "@/lib/server/settings";
import type { CurrentStaff } from "@/lib/server/staff-session";
import { openOrJoinServiceSession } from "@/lib/server/service-session";
import { SEED_SECOND_CODE, SEED_TENANT_SLUG, seedHqBranch } from "@/scripts/_shared/seed-branch";

/**
 * Smoke test ของเมนูกลางของเชน (spec archive/report/2026-09-24-plan-chain-menu-design.md)
 *
 * ใช้ HQ + Q7 ของ seed · ข้อมูลทดสอบทุกแถวชื่อขึ้นต้นด้วย PREFIX และถูกล้างทั้งก่อนและหลังรัน
 * ยอดที่คาดหวังอ่านจากแถวที่เทสต์สร้างเอง ไม่ใช่เมนู seed (ชื่อ/ราคา seed เปลี่ยนได้)
 */

const PREFIX = "SMK-CM";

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

async function loadStaff(id: string): Promise<CurrentStaff> {
  return prisma.staff.findUniqueOrThrow({ where: { id }, include: { branch: true } });
}

/** ล้างทุกแถวที่สคริปต์นี้สร้าง — ค่าตั้งต่อร้าน/ตารางกลางเป็น Cascade ตามเมนู/ตัวเลือก */
async function cleanup(tenantId: string) {
  const items = await prisma.menuItem.findMany({
    where: { tenantId, name: { startsWith: PREFIX } },
    select: { id: true },
  });
  const itemIds = items.map((item) => item.id);
  const groups = await prisma.modifierGroup.findMany({
    where: { tenantId, name: { startsWith: PREFIX } },
    select: { id: true },
  });
  const groupIds = groups.map((group) => group.id);
  const categoryIds = (
    await prisma.menuCategory.findMany({ where: { tenantId, name: { startsWith: PREFIX } }, select: { id: true } })
  ).map((category) => category.id);

  // ออร์เดอร์ที่อ้างเมนูทดสอบ → ใบเสร็จ → การรับเงิน → รอบ (FK เป็น Restrict)
  const orderIds = (
    await prisma.orderItem.findMany({ where: { menuItemId: { in: itemIds } }, select: { orderId: true } })
  ).map((row) => row.orderId);

  if (orderIds.length > 0) {
    const sessionIds = (
      await prisma.order.findMany({ where: { id: { in: orderIds } }, select: { serviceSessionId: true } })
    )
      .map((row) => row.serviceSessionId)
      .filter((id): id is string => id !== null);
    const paymentIds = (
      await prisma.payment.findMany({ where: { serviceSessionId: { in: sessionIds } }, select: { id: true } })
    ).map((payment) => payment.id);

    await prisma.order.deleteMany({ where: { serviceSessionId: { in: sessionIds } } });
    await prisma.receipt.deleteMany({ where: { paymentId: { in: paymentIds } } });
    await prisma.payment.deleteMany({ where: { id: { in: paymentIds } } });
    await prisma.serviceSession.deleteMany({ where: { id: { in: sessionIds } } });
    await prisma.salePoint.updateMany({
      where: { id: "seed-q7-table-c3" },
      data: { status: "AVAILABLE" },
    });
  }

  await prisma.menuItemModifierGroup.deleteMany({
    where: { OR: [{ menuItemId: { in: itemIds } }, { modifierGroupId: { in: groupIds } }] },
  });
  await prisma.modifier.deleteMany({ where: { modifierGroupId: { in: groupIds } } });
  await prisma.modifierGroup.deleteMany({ where: { id: { in: groupIds } } });
  await prisma.menuItem.deleteMany({ where: { id: { in: itemIds } } });
  await prisma.menuCategory.deleteMany({ where: { tenantId, name: { startsWith: PREFIX } } });
  await prisma.auditLog.deleteMany({
    where: { action: { startsWith: "menu." }, entityId: { in: [...itemIds, ...groupIds, ...categoryIds] } },
  });
}

async function main() {
  const hq: MenuBranch = await seedHqBranch();
  const q7Original = await prisma.branch.findFirstOrThrow({
    where: { code: SEED_SECOND_CODE, tenant: { slug: SEED_TENANT_SLUG } },
    include: { tenant: { select: { menuCurrency: true } } },
  });
  const tenantId = hq.tenantId;
  const { menuCurrency } = q7Original.tenant;

  await cleanup(tenantId);

  try {
    // ชุดนี้ทดสอบเมนูเชนที่ขายได้ทั้งสองร้าน — Q7 ของ seed เป็น VND แต่เมนูเชนเป็นกีบ (2026-12-22)
    // จึงตั้ง Q7 เป็นสกุลเดียวกับเชนชั่วคราว แล้วคืนใน finally · เคสคนละสกุลอยู่ที่ A9/A10
    const q7: MenuBranch = await prisma.branch.update({
      where: { id: q7Original.id },
      data: { currency: menuCurrency },
    });

    console.log("\n── A. ด่านเดียวที่ตัดสินราคา (menu-resolve.ts) ─────────────────\n");

    const cat = await prisma.menuCategory.create({
      data: { tenantId, branchId: null, name: `${PREFIX} หมวดเชน` },
    });
    const chainItem = await prisma.menuItem.create({
      data: { tenantId, branchId: null, categoryId: cat.id, name: `${PREFIX} เชน`, basePrice: 50_000, stationCode: "HOT" },
    });
    const dessert = await prisma.menuItem.create({
      data: { tenantId, branchId: null, categoryId: cat.id, name: `${PREFIX} หวาน`, basePrice: 30_000, stationCode: "DESSERT" },
    });
    const q7Own = await prisma.menuItem.create({
      data: { tenantId, branchId: q7.id, categoryId: cat.id, name: `${PREFIX} ของ Q7`, basePrice: 40_000, stationCode: "BAR" },
    });

    const find = async (branch: MenuBranch, id: string) =>
      (await resolveBranchMenu(branch)).flatMap((category) => category.items).find((item) => item.id === id);

    const hqChain = await find(hq, chainItem.id);
    const q7Chain = await find(q7, chainItem.id);
    check(
      "A1 เมนูเชนขายได้ทั้ง HQ และ Q7 ด้วยราคาเชน",
      hqChain?.price === 50_000 && hqChain.sellable && q7Chain?.price === 50_000 && q7Chain.sellable,
      `HQ ${hqChain?.price}/${hqChain?.reasons} · Q7 ${q7Chain?.price}/${q7Chain?.reasons}`,
    );
    check(
      "A2 สถานีของแต่ละร้านหาจากรหัส",
      hqChain?.stationId === "seed-station-hot" && q7Chain?.stationId === "seed-q7-station-hot",
      `HQ ${hqChain?.stationId} · Q7 ${q7Chain?.stationId}`,
    );

    const q7Dessert = await find(q7, dessert.id);
    check(
      "A3 Q7 ไม่มีสถานี DESSERT → no_station · HQ ขายได้",
      q7Dessert?.reasons.includes("no_station") === true && (await find(hq, dessert.id))?.sellable === true,
      `Q7 ${q7Dessert?.reasons}`,
    );

    check(
      "A4 เมนูของ Q7 ไม่โผล่ที่ HQ · ที่ Q7 เป็นราคาของตัวเอง",
      (await find(hq, q7Own.id)) === undefined && (await find(q7, q7Own.id))?.priceSource === "own",
    );

    await prisma.menuItemBranchSetting.create({
      data: { menuItemId: chainItem.id, branchId: q7.id, soldOut: true },
    });
    check(
      "A5 ของหมดที่ Q7 ไม่กระทบ HQ",
      (await find(q7, chainItem.id))?.reasons.includes("sold_out") === true &&
        (await find(hq, chainItem.id))?.sellable === true,
    );

    const q7Setting = { menuItemId_branchId: { menuItemId: chainItem.id, branchId: q7.id } };
    await prisma.menuItemBranchSetting.update({ where: q7Setting, data: { soldOut: false, offered: false } });
    check("A6 ไม่เปิดขายที่ Q7 → not_offered", (await find(q7, chainItem.id))?.reasons.includes("not_offered") === true);

    await prisma.menuItemBranchSetting.update({ where: q7Setting, data: { offered: true, price: 55_000 } });
    const q7Priced = await find(q7, chainItem.id);
    check(
      "A7 ราคาของร้านทับราคาเชน (HQ ยังราคาเชน)",
      q7Priced?.price === 55_000 && q7Priced.priceSource === "branch" && (await find(hq, chainItem.id))?.price === 50_000,
      `Q7 ${q7Priced?.price}/${q7Priced?.priceSource}`,
    );

    await prisma.menuItem.update({ where: { id: chainItem.id }, data: { isAvailable: false } });
    check(
      "A8 เจ้าของหยุดขายทั้งเชน → chain_stopped ทั้งสองร้าน",
      (await find(hq, chainItem.id))?.reasons.includes("chain_stopped") === true &&
        (await find(q7, chainItem.id))?.reasons.includes("chain_stopped") === true,
    );
    await prisma.menuItem.update({ where: { id: chainItem.id }, data: { isAvailable: true } });

    // ร้านคนละสกุล: ใช้ branch ที่เปลี่ยนสกุลในหน่วยความจำ ไม่แตะแถว Q7 จริง
    const q7Foreign: MenuBranch = { ...q7, currency: menuCurrency === "VND" ? "LAK" : "VND" };
    check(
      "A9 ร้านคนละสกุลไม่มีราคาเชน → no_price · ราคาร้านที่ตั้งไว้ใช้ได้",
      (await find(q7Foreign, dessert.id))?.reasons.includes("no_price") === true &&
        (await find(q7Foreign, chainItem.id))?.price === 55_000,
    );

    const group = await prisma.modifierGroup.create({
      data: { tenantId, branchId: null, name: `${PREFIX} กลุ่ม`, required: true, minSelect: 1, maxSelect: 1 },
    });
    const free = await prisma.modifier.create({
      data: { tenantId, branchId: null, modifierGroupId: group.id, name: `${PREFIX} ฟรี`, priceDelta: 0, sortOrder: 1 },
    });
    const paid = await prisma.modifier.create({
      data: { tenantId, branchId: null, modifierGroupId: group.id, name: `${PREFIX} เสียเงิน`, priceDelta: 10_000, sortOrder: 2 },
    });
    await prisma.menuItemModifierGroup.create({ data: { menuItemId: chainItem.id, modifierGroupId: group.id } });

    const mods = async (branch: MenuBranch) => (await find(branch, chainItem.id))?.groups[0]?.modifiers ?? [];
    const foreignMods = await mods(q7Foreign);
    check(
      "A10 ตัวเลือกฟรี (0) ใช้ได้ข้ามสกุล · ตัวเลือกเสียเงินไม่มีราคา",
      foreignMods.find((m) => m.id === free.id)?.sellable === true &&
        foreignMods.find((m) => m.id === paid.id)?.reasons.includes("no_price") === true,
    );

    await prisma.modifierBranchSetting.create({ data: { modifierId: paid.id, branchId: q7.id, price: 12_000 } });
    check(
      "A11 ราคาตัวเลือกของร้านทับของเชน (HQ ยังของเชน)",
      (await mods(q7)).find((m) => m.id === paid.id)?.price === 12_000 &&
        (await mods(hq)).find((m) => m.id === paid.id)?.price === 10_000,
    );

    await prisma.modifierBranchSetting.create({ data: { modifierId: free.id, branchId: q7.id, soldOut: true } });
    await prisma.modifierBranchSetting.update({
      where: { modifierId_branchId: { modifierId: paid.id, branchId: q7.id } },
      data: { soldOut: true },
    });
    check(
      "A12 กลุ่มบังคับที่ไม่เหลือตัวเลือกขายได้ → เมนูขายไม่ได้ที่ Q7 · HQ ยังขายได้",
      (await find(q7, chainItem.id))?.sellable === false && (await find(hq, chainItem.id))?.sellable === true,
      `Q7 ${(await find(q7, chainItem.id))?.reasons}`,
    );
    // คืนตัวเลือกให้ขายได้ สำหรับหัวข้อถัดไป
    await prisma.modifierBranchSetting.updateMany({
      where: { modifierId: { in: [free.id, paid.id] }, branchId: q7.id },
      data: { soldOut: false },
    });

    check(
      "A13 resolveBranchMenuItem ตรงกับตัวในลิสต์ · มองไม่เห็นเมนูร้านอื่น",
      (await resolveBranchMenuItem(hq, chainItem.id))?.price === (await find(hq, chainItem.id))?.price &&
        (await resolveBranchMenuItem(hq, q7Own.id)) === null,
    );

    console.log("\n── B. ลูกค้า · POS · ตะกร้า อ่านผ่านตัว resolve ─────────────────\n");

    const menuIds = async (branch: MenuBranch) =>
      (await getCustomerMenu(branch)).flatMap((category) => category.items).map((item) => item.id);
    check(
      "B1 เมนูลูกค้า Q7 ไม่มีของหวาน (ไม่มีสถานี) · HQ มี",
      !(await menuIds(q7)).includes(dessert.id) && (await menuIds(hq)).includes(dessert.id),
    );

    const q7Detail = await getCustomerMenuItem(q7, chainItem.id);
    check(
      "B2 หน้ารายละเอียด Q7 ใช้ราคาของร้าน และราคาตัวเลือกของร้าน",
      q7Detail?.basePrice === 55_000 &&
        q7Detail.modifierGroups[0]?.modifierGroup.modifiers.find((m) => m.id === paid.id)?.priceDelta === 12_000,
      `${q7Detail?.basePrice}`,
    );

    const q7Table = await prisma.salePoint.findUniqueOrThrow({ where: { id: "seed-q7-table-c3" } });
    const q7Full = await prisma.branch.findUniqueOrThrow({ where: { id: q7.id } });
    const session = await openOrJoinServiceSession({ tableId: q7Table.id, branchId: q7.id, pax: 1 });
    const cartInput = {
      serviceSessionId: session.id,
      branchId: q7.id,
      tableId: q7Table.id,
      timezone: q7Full.timezone,
      quantity: 1,
      note: null,
    };

    const added = await addToCart({ ...cartInput, menuItemId: chainItem.id, modifierIds: [paid.id] });
    const expected = await resolveBranchMenuItem(q7, chainItem.id);
    const line = await prisma.orderItem.findFirst({
      where: { order: { serviceSessionId: session.id }, menuItemId: chainItem.id },
      include: { modifiers: true },
    });
    check(
      "B3 ตะกร้า Q7 snapshot ราคา/สถานี/ตัวเลือกจากตัว resolve",
      added.ok &&
        line !== null &&
        line.unitPriceSnapshot === expected?.price &&
        line.stationId === expected?.stationId &&
        line.stationId === "seed-q7-station-hot" &&
        line.modifiers[0]?.priceDeltaSnapshot ===
          expected?.groups[0]?.modifiers.find((m) => m.id === paid.id)?.price,
      `unit ${line?.unitPriceSnapshot} · station ${line?.stationId} · mod ${line?.modifiers[0]?.priceDeltaSnapshot}`,
    );

    const noStation = await addToCart({ ...cartInput, menuItemId: dessert.id, modifierIds: [] });
    check(
      "B4 สั่งของหวานที่ Q7 → error.item_no_station",
      !noStation.ok && noStation.errorKey === "error.item_no_station",
      noStation.ok ? "ok" : noStation.errorKey,
    );

    const hqTable = "seed-table-b2";
    const hqSession = await openOrJoinServiceSession({ tableId: hqTable, branchId: hq.id, pax: 1 });
    const foreign = await addToCart({
      ...cartInput,
      serviceSessionId: hqSession.id,
      branchId: hq.id,
      tableId: hqTable,
      menuItemId: q7Own.id,
      modifierIds: [],
    });
    check(
      "B5 สั่งเมนูของ Q7 จาก HQ → error.item_unavailable (มองไม่เห็น)",
      !foreign.ok && foreign.errorKey === "error.item_unavailable",
      foreign.ok ? "ok" : foreign.errorKey,
    );
    await prisma.serviceSession.deleteMany({ where: { id: hqSession.id } });
    await prisma.salePoint.update({ where: { id: hqTable }, data: { status: "AVAILABLE" } });

    console.log("\n── C. หลังร้าน: สิทธิ์ · เจ้าของแถว · ค่าตั้งร้าน · สถานี ─────────\n");

    const owner = await loadStaff("seed-staff-owner");
    const kitchenHq = await loadStaff("seed-staff-kitchen");
    const q7Manager = await loadStaff("seed-q7-manager");

    check(
      "C1 canEditChainMenu = เจ้าของเท่านั้น",
      canEditChainMenu("OWNER") &&
        (["MANAGER", "CASHIER", "SERVER", "KITCHEN"] as const).every((role) => !canEditChainMenu(role)),
    );

    const itemInput = {
      id: null,
      name: `${PREFIX} ใหม่`,
      description: null,
      categoryId: cat.id,
      stationCode: "HOT",
      imageUrl: null,
      basePriceText: "60.000",
    };
    const managerChain = await upsertMenuItem(q7Manager, { ...itemInput, owner: "chain" });
    const managerEdit = await upsertMenuItem(q7Manager, { ...itemInput, id: chainItem.id });
    check(
      "C2 ผู้จัดการสร้าง/แก้เมนูเชนไม่ได้",
      !managerChain.ok &&
        managerChain.errorKey === "error.cannot_edit_chain_menu" &&
        !managerEdit.ok &&
        managerEdit.errorKey === "error.cannot_edit_chain_menu",
    );

    const created = await upsertMenuItem(owner, { ...itemInput, owner: "chain" });
    const createdRow = created.ok ? await prisma.menuItem.findUnique({ where: { id: created.id } }) : null;
    const createdAudit = created.ok
      ? await prisma.auditLog.findFirst({ where: { entityId: created.id, action: "menu.menuItem.create" } })
      : null;
    check(
      "C3 เจ้าของสร้างเมนูเชนได้ · branchId null · AuditLog scope chain",
      created.ok &&
        createdRow?.branchId === null &&
        createdRow.tenantId === tenantId &&
        (createdAudit?.metadata as { scope?: string } | null)?.scope === "chain",
    );

    if (!created.ok) throw new Error("สร้างเมนูเชนไม่ได้ — หยุดหัวข้อ C");

    const events: string[] = [];
    const stopHq = subscribeToBranch(hq.id, (event) => events.push(`hq:${event.type}`));
    const stopQ7 = subscribeToBranch(q7.id, (event) => events.push(`q7:${event.type}`));
    await upsertMenuItem(owner, { ...itemInput, id: created.id, basePriceText: "62.000" });
    stopHq();
    stopQ7();
    check(
      "C3b แก้ราคาเมนูเชนครั้งเดียว ทั้งสองร้านเห็น + ได้สัญญาณทั้งสองร้าน",
      (await resolveBranchMenuItem(hq, created.id))?.price === 62_000 &&
        (await resolveBranchMenuItem(q7, created.id))?.price === 62_000 &&
        events.includes("hq:menu.changed") &&
        events.includes("q7:menu.changed"),
      events.join(","),
    );

    const setPrice = await setMenuItemBranchSetting(q7Manager, chainItem.id, { offered: true, priceText: "58.000" });
    const q7Row = await prisma.menuItemBranchSetting.findUnique({ where: q7Setting });
    const priceAudit = await prisma.auditLog.findFirst({
      where: { entityId: chainItem.id, action: "menu.menuItem.branch_setting" },
      orderBy: { createdAt: "desc" },
    });
    check(
      "C4 ผู้จัดการ Q7 ตั้งราคา Q7 ได้ · AuditLog เก็บราคาก่อน",
      setPrice.ok &&
        q7Row?.price === 58_000 &&
        priceAudit?.branchId === q7.id &&
        (priceAudit.metadata as { before?: { price?: number } }).before?.price === 55_000,
      `${q7Row?.price}`,
    );

    await setMenuItemBranchSetting(q7Manager, chainItem.id, { offered: true, priceText: "" });
    check(
      "C5 ลบราคาของร้าน → กลับไปใช้ราคาเชน",
      (await prisma.menuItemBranchSetting.findUnique({ where: q7Setting }))?.price === null &&
        (await resolveBranchMenuItem(q7, chainItem.id))?.price === 50_000,
    );

    const kitchenSoldOut = await setAvailability(kitchenHq, "menuItem", chainItem.id, false);
    const hqSetting = await prisma.menuItemBranchSetting.findUnique({
      where: { menuItemId_branchId: { menuItemId: chainItem.id, branchId: hq.id } },
    });
    check(
      "C6 ครัว HQ กดของหมดบนเมนูเชน = หมดเฉพาะ HQ",
      kitchenSoldOut.ok &&
        hqSetting?.soldOut === true &&
        (await prisma.menuItem.findUniqueOrThrow({ where: { id: chainItem.id } })).isAvailable &&
        (await resolveBranchMenuItem(q7, chainItem.id))?.sellable === true,
    );
    await setAvailability(kitchenHq, "menuItem", chainItem.id, true);

    const kitchenCategory = await setAvailability(kitchenHq, "category", cat.id, false);
    check(
      "C7 ครัวปิดหมวดของเชนไม่ได้ (กระทบทุกร้าน)",
      !kitchenCategory.ok && kitchenCategory.errorKey === "error.cannot_edit_chain_menu",
    );

    const stopped = await setChainStopped(owner, "menuItem", chainItem.id, true);
    const managerStop = await setChainStopped(q7Manager, "menuItem", chainItem.id, false);
    check(
      "C8 เจ้าของหยุดขายทั้งเชนได้ · ผู้จัดการไม่ได้",
      stopped.ok &&
        (await resolveBranchMenuItem(q7, chainItem.id))?.reasons.includes("chain_stopped") === true &&
        !managerStop.ok,
    );
    await setChainStopped(owner, "menuItem", chainItem.id, false);

    const q7Item = await upsertMenuItem(q7Manager, { ...itemInput, name: `${PREFIX} Q7 สร้าง`, basePriceText: "45.000" });
    const q7ItemRow = q7Item.ok ? await prisma.menuItem.findUnique({ where: { id: q7Item.id } }) : null;
    check(
      "C9 ผู้จัดการ Q7 สร้างเมนูของร้านในหมวดเชนได้",
      q7Item.ok && q7ItemRow?.branchId === q7.id && q7ItemRow.basePrice === 45_000,
    );

    // หมวดของร้านที่เจ้าของกำลังทำงานอยู่ (HQ) — หมวดของ Q7 เจ้าของที่ HQ มองไม่เห็นอยู่แล้ว
    const hqCategory = await upsertCategory(owner, { id: null, name: `${PREFIX} หมวด HQ`, owner: "branch" });
    const chainInBranchCategory = hqCategory.ok
      ? await upsertMenuItem(owner, { ...itemInput, owner: "chain", categoryId: hqCategory.id })
      : null;
    check(
      "C10 เมนูเชนต้องอยู่ในหมวดเชน (หมวดของร้านใช้ไม่ได้)",
      hqCategory.ok &&
        chainInBranchCategory !== null &&
        !chainInBranchCategory.ok &&
        chainInBranchCategory.errorKey === "error.chain_item_needs_chain_category",
    );

    const q7Group = await upsertModifierGroup(q7Manager, {
      id: null,
      name: `${PREFIX} กลุ่ม Q7`,
      required: false,
      minSelect: 0,
      maxSelect: 1,
      modifiers: [{ id: null, name: `${PREFIX} ตัวเลือก Q7`, priceDeltaText: "0" }],
    });
    const linkForeign = q7Group.ok ? await setMenuItemModifierGroups(owner, chainItem.id, [q7Group.id]) : null;
    check(
      "C11 เมนูเชนผูกกลุ่มของร้านไม่ได้",
      linkForeign !== null && !linkForeign.ok && linkForeign.errorKey === "error.modifier_groups_foreign",
    );

    const ownerAtHq = owner;
    const deleteDessert = await deleteStation(ownerAtHq, "seed-station-dessert");
    const hotStation = await prisma.station.findUniqueOrThrow({ where: { id: "seed-station-hot" } });
    const renameHot = await upsertStation(ownerAtHq, hotStation.id, {
      code: "HOT2",
      name: hotStation.name,
      sortOrder: hotStation.sortOrder,
      isActive: hotStation.isActive,
    });
    check(
      "C12 ลบ/เปลี่ยนรหัสสถานีที่เมนูใช้อยู่ไม่ได้",
      !deleteDessert.ok &&
        !renameHot.ok &&
        renameHot.errorKey.startsWith("error.station_code_in_use") &&
        (await prisma.station.findUniqueOrThrow({ where: { id: "seed-station-hot" } })).code === "HOT",
      `${deleteDessert.ok ? "ok" : deleteDessert.errorKey} · ${renameHot.ok ? "ok" : renameHot.errorKey}`,
    );

    const managerMove = await moveSortOrder(q7Manager, "menuItem", chainItem.id, "up");
    check(
      "C13 ผู้จัดการเลื่อนลำดับเมนูเชนไม่ได้",
      !managerMove.ok && managerMove.errorKey === "error.cannot_edit_chain_menu",
    );
  } finally {
    await prisma.branch.update({ where: { id: q7Original.id }, data: { currency: q7Original.currency } });
    await cleanup(tenantId);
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
