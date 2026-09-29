import "dotenv/config";

import { buildMenuTranslations, localizedMenuText, readMenuTranslation } from "@/lib/menu-i18n";
import { prisma } from "@/lib/server/db";
import { getCustomerMenu, getCustomerMenuItem } from "@/lib/server/menu";
import {
  setMenuItemModifierGroups,
  upsertCategory,
  upsertMenuItem,
  upsertModifierGroup,
} from "@/lib/server/menu-admin";
import type { CurrentStaff } from "@/lib/server/staff-session";

/**
 * Smoke test ของชื่อเมนูหลายภาษา (2026-09-26)
 *
 *     npm run smoke:menu-i18n
 *
 * สิ่งที่ต้องพิสูจน์:
 *   1. ภาษาหลัก (vi) ใช้ชื่อหลักเสมอ · EN มีคำแปล = คำแปล · ไม่มี/ว่าง = ชื่อหลัก (ไม่มีวันขึ้นช่องว่าง)
 *   2. Json ผิดรูป (แก้มือ/ข้อมูลเก่า) ไม่พัง — ตกกลับชื่อหลัก
 *   3. บันทึกผ่านทางหลังร้านเดิม (หมวด · เมนู · กลุ่มตัวเลือก · ตัวเลือก) แล้วหน้าลูกค้า EN เห็นคำแปลทุกชั้น
 *   4. ไม่ส่ง translations = ไม่แตะคำแปลเดิม · ส่ง null = ล้าง
 *
 * สร้างหมวด/เมนู/กลุ่มของร้าน HQ เอง แล้วลบทิ้งตอนจบ (ยังไม่เคยถูกสั่ง จึงลบได้)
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

async function main() {
  const owner: CurrentStaff = await prisma.staff.findUniqueOrThrow({
    where: { id: "seed-staff-owner" },
    include: { branch: true },
  });
  const created = { category: "", item: "", group: "" };

  try {
    // ── 1-2. ฟังก์ชันล้วน ────────────────────────────────────────────────
    const tr = { en: { name: "Broken rice", description: "Grilled pork" } };
    check("vi = ชื่อหลัก", localizedMenuText("Cơm tấm", tr, "vi") === "Cơm tấm");
    check("en มีคำแปล = คำแปล", localizedMenuText("Cơm tấm", tr, "en") === "Broken rice");
    check("en คำอธิบาย", localizedMenuText("Sườn", tr, "en", "description") === "Grilled pork");
    check("ไม่มีคำแปล = ชื่อหลัก", localizedMenuText("Cơm tấm", null, "en") === "Cơm tấm");
    check("คำแปลเป็นช่องว่าง = ชื่อหลัก", localizedMenuText("Cơm tấm", { en: { name: "   " } }, "en") === "Cơm tấm");
    check("Json ผิดรูป (array/ตัวเลข) = ชื่อหลัก", localizedMenuText("Cơm tấm", [1, 2], "en") === "Cơm tấm" && localizedMenuText("X", { en: { name: 5 } }, "en") === "X");
    check("ไม่ระบุภาษา = ชื่อหลัก", localizedMenuText("Cơm tấm", tr, undefined) === "Cơm tấm");
    check("build: ช่องว่างทั้งหมด = null", buildMenuTranslations({ en: { name: " ", description: "" } }) === null);
    check("build: ตัดช่องว่างหัวท้าย", readMenuTranslation(buildMenuTranslations({ en: { name: "  Pho  " } }), "en", "name") === "Pho");
    check("build: ไม่เก็บภาษาหลัก", buildMenuTranslations({ vi: { name: "Phở" } } as never) === null);

    // ── 3. บันทึกผ่านหลังร้าน → หน้าลูกค้า ──────────────────────────────────
    const cat = await upsertCategory(owner, {
      id: null, name: "I18N Món thử", owner: "branch",
      translations: buildMenuTranslations({ en: { name: "I18N Test dishes" } }),
    });
    check("บันทึกหมวดพร้อมคำแปล", cat.ok, cat.ok ? "" : cat.errorKey);
    if (!cat.ok) return;
    created.category = cat.id;

    const group = await upsertModifierGroup(owner, {
      id: null, name: "I18N Độ cay", required: false, minSelect: 0, maxSelect: 1, owner: "branch",
      translations: buildMenuTranslations({ en: { name: "I18N Spice level" } }),
      modifiers: [
        { id: null, name: "I18N Không cay", priceDeltaText: "0", translations: buildMenuTranslations({ en: { name: "I18N Not spicy" } }) },
        { id: null, name: "I18N Cay", priceDeltaText: "0", translations: null },
      ],
    });
    check("บันทึกกลุ่มตัวเลือกพร้อมคำแปล", group.ok, group.ok ? "" : group.errorKey);
    if (!group.ok) return;
    created.group = group.id;

    const item = await upsertMenuItem(owner, {
      id: null, name: "I18N Cơm thử", description: "I18N Mô tả", categoryId: cat.id, stationCode: "HOT",
      imageUrl: null, basePriceText: "30000", owner: "branch",
      translations: buildMenuTranslations({ en: { name: "I18N Test rice", description: "I18N Description" } }),
    });
    check("บันทึกเมนูพร้อมคำแปล", item.ok, item.ok ? "" : item.errorKey);
    if (!item.ok) return;
    created.item = item.id;
    await setMenuItemModifierGroups(owner, item.id, [group.id]);

    const findItem = (menu: Awaited<ReturnType<typeof getCustomerMenu>>) =>
      menu.flatMap((c) => c.items.map((i) => ({ ...i, categoryName: c.name }))).find((i) => i.id === item.id);

    const en = findItem(await getCustomerMenu(owner.branch, "en"));
    check("ลูกค้า EN: ชื่อเมนูเป็นอังกฤษ", en?.name === "I18N Test rice", en?.name);
    check("ลูกค้า EN: คำอธิบายเป็นอังกฤษ", en?.description === "I18N Description", `${en?.description}`);
    check("ลูกค้า EN: ชื่อหมวดเป็นอังกฤษ", en?.categoryName === "I18N Test dishes", en?.categoryName);

    const vi = findItem(await getCustomerMenu(owner.branch, "vi"));
    check("ลูกค้า VI: ชื่อหลัก", vi?.name === "I18N Cơm thử" && vi?.categoryName === "I18N Món thử", `${vi?.name} / ${vi?.categoryName}`);

    const detail = await getCustomerMenuItem(owner.branch, item.id, "en");
    const g = detail?.modifierGroups.find((x) => x.modifierGroup.id === group.id)?.modifierGroup;
    check("หน้าจาน EN: ชื่อเมนู", detail?.name === "I18N Test rice", detail?.name);
    check("หน้าจาน EN: ชื่อกลุ่มตัวเลือก", g?.name === "I18N Spice level", g?.name);
    const names = g?.modifiers.map((m) => m.name) ?? [];
    check("หน้าจาน EN: ตัวเลือกที่แปลแล้ว", names.includes("I18N Not spicy"), names.join(", "));
    check("หน้าจาน EN: ตัวเลือกที่ไม่มีคำแปล = ชื่อหลัก", names.includes("I18N Cay"), names.join(", "));

    // ── 4. ไม่ส่ง = ไม่แตะ · null = ล้าง ──────────────────────────────────
    await upsertMenuItem(owner, {
      id: item.id, name: "I18N Cơm thử 2", description: "I18N Mô tả", categoryId: cat.id, stationCode: "HOT",
      imageUrl: null, basePriceText: "30000",
    });
    const kept = await prisma.menuItem.findUniqueOrThrow({ where: { id: item.id } });
    check("แก้เมนูโดยไม่ส่ง translations = คำแปลเดิมอยู่", readMenuTranslation(kept.translations, "en", "name") === "I18N Test rice");

    await upsertMenuItem(owner, {
      id: item.id, name: "I18N Cơm thử 2", description: "I18N Mô tả", categoryId: cat.id, stationCode: "HOT",
      imageUrl: null, basePriceText: "30000", translations: null,
    });
    const cleared = await prisma.menuItem.findUniqueOrThrow({ where: { id: item.id } });
    check("ส่ง null = ล้างคำแปล", cleared.translations === null);
    const fallback = findItem(await getCustomerMenu(owner.branch, "en"));
    check("ล้างแล้ว EN ตกกลับชื่อหลัก", fallback?.name === "I18N Cơm thử 2", fallback?.name);
  } finally {
    if (created.item) {
      await prisma.menuItemModifierGroup.deleteMany({ where: { menuItemId: created.item } });
      await prisma.menuItem.deleteMany({ where: { id: created.item } });
    }
    if (created.group) {
      await prisma.modifier.deleteMany({ where: { modifierGroupId: created.group } });
      await prisma.modifierGroup.deleteMany({ where: { id: created.group } });
    }
    if (created.category) await prisma.menuCategory.deleteMany({ where: { id: created.category } });
    await prisma.$disconnect();
  }

  console.log(`\nรวม ${passed + failed} เคส — PASS ${passed} · FAIL ${failed}\n`);
}

main().catch(async (error) => {
  console.error(error);
  process.exitCode = 1;
  await prisma.$disconnect();
});
