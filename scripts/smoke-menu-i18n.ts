import "dotenv/config";

import { buildMenuTranslations, dishTranslations, localizedMenuText, readMenuTranslation } from "@/lib/menu-i18n";
import { translateDish } from "@/lib/server/dish-translate";
import { prisma } from "@/lib/server/db";
import { getCustomerMenu, getCustomerMenuItem } from "@/lib/server/menu";
import { staffLineNames } from "@/lib/server/menu-i18n-lines";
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
 *   1. ภาษาหลัก (en) ใช้ชื่อหลักเสมอ · VI มีคำแปล = คำแปล · ไม่มี/ว่าง = ชื่อหลัก (ไม่มีวันขึ้นช่องว่าง)
 *   2. Json ผิดรูป (แก้มือ/ข้อมูลเก่า) ไม่พัง — ตกกลับชื่อหลัก
 *   3. บันทึกผ่านทางหลังร้านเดิม (หมวด · เมนู · กลุ่มตัวเลือก · ตัวเลือก) แล้วหน้าลูกค้า VI เห็นคำแปลทุกชั้น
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
    const tr = { vi: { name: "Cơm tấm", description: "Sườn" } };
    check("en = ชื่อหลัก", localizedMenuText("Broken rice", tr, "en") === "Broken rice");
    check("vi มีคำแปล = คำแปล", localizedMenuText("Broken rice", tr, "vi") === "Cơm tấm");
    check("vi คำอธิบาย", localizedMenuText("Grilled pork", tr, "vi", "description") === "Sườn");
    check("ไม่มีคำแปล = ชื่อหลัก", localizedMenuText("Broken rice", null, "vi") === "Broken rice");
    check("คำแปลเป็นช่องว่าง = ชื่อหลัก", localizedMenuText("Broken rice", { vi: { name: "   " } }, "vi") === "Broken rice");
    check("Json ผิดรูป (array/ตัวเลข) = ชื่อหลัก", localizedMenuText("Broken rice", [1, 2], "vi") === "Broken rice" && localizedMenuText("X", { vi: { name: 5 } }, "vi") === "X");
    check("ไม่ระบุภาษา = ชื่อหลัก", localizedMenuText("Broken rice", tr, undefined) === "Broken rice");
    check("build: ช่องว่างทั้งหมด = null", buildMenuTranslations({ vi: { name: " ", description: "" } }) === null);
    check("build: ตัดช่องว่างหัวท้าย", readMenuTranslation(buildMenuTranslations({ vi: { name: "  Pho  " } }), "vi", "name") === "Pho");
    check("build: ไม่เก็บภาษาหลัก", buildMenuTranslations({ en: { name: "Phở" } } as never) === null);

    // ── ภาษาเฉพาะชื่อเมนู ไทย/ลาว/จีน/เกาหลี (2026-11-07) ─────────────────
    const dishBuilt = buildMenuTranslations({
      vi: { name: "Pho" },
      th: { name: " เฝอเนื้อ ", description: "ซุปก๋วยเตี๋ยว" },
      ko: { name: "소고기 쌀국수" },
      zh: { name: "" },
      ja: { name: "フォー" },
    } as never);
    check("build: เก็บไทย (ตัดช่องว่าง) + เกาหลี", readMenuTranslation(dishBuilt, "th", "name") === "เฝอเนื้อ" && readMenuTranslation(dishBuilt, "ko", "name") === "소고기 쌀국수");
    check("build: ภาษาที่ไม่รองรับ (ja) ไม่ถูกเก็บ", !Object.keys(dishBuilt ?? {}).includes("ja"), JSON.stringify(dishBuilt));
    check("build: ช่องว่าง (zh) ไม่ถูกเก็บ", !Object.keys(dishBuilt ?? {}).includes("zh"));
    const listed = dishTranslations(dishBuilt);
    check("dishTranslations: เฉพาะภาษาที่มีชื่อ ตามลำดับ th → ko", listed.map((x) => x.lang).join(",") === "th,ko", listed.map((x) => x.lang).join(","));
    check("dishTranslations: ไม่มีคำอธิบาย = null", listed[1]?.description === null && listed[0]?.description === "ซุปก๋วยเตี๋ยว");
    check("dishTranslations: Json ผิดรูปไม่พัง", dishTranslations("oops").length === 0 && dishTranslations(null).length === 0);

    // ── 3. บันทึกผ่านหลังร้าน → หน้าลูกค้า ──────────────────────────────────
    const cat = await upsertCategory(owner, {
      id: null, name: "I18N Test dishes", owner: "branch",
      translations: buildMenuTranslations({ vi: { name: "I18N Món thử" } }),
    });
    check("บันทึกหมวดพร้อมคำแปล", cat.ok, cat.ok ? "" : cat.errorKey);
    if (!cat.ok) return;
    created.category = cat.id;

    const group = await upsertModifierGroup(owner, {
      id: null, name: "I18N Spice level", required: false, minSelect: 0, maxSelect: 1, owner: "branch",
      translations: buildMenuTranslations({ vi: { name: "I18N Độ cay" } }),
      modifiers: [
        { id: null, name: "I18N Not spicy", priceDeltaText: "0", translations: buildMenuTranslations({ vi: { name: "I18N Không cay" } }) },
        { id: null, name: "I18N Spicy", priceDeltaText: "0", translations: null },
      ],
    });
    check("บันทึกกลุ่มตัวเลือกพร้อมคำแปล", group.ok, group.ok ? "" : group.errorKey);
    if (!group.ok) return;
    created.group = group.id;

    const item = await upsertMenuItem(owner, {
      id: null, name: "I18N Test rice", description: "I18N Description", categoryId: cat.id, stationCode: "HOT",
      imageUrl: null, basePriceText: "30000", owner: "branch",
      translations: buildMenuTranslations({ vi: { name: "I18N Cơm thử", description: "I18N Mô tả" } }),
    });
    check("บันทึกเมนูพร้อมคำแปล", item.ok, item.ok ? "" : item.errorKey);
    if (!item.ok) return;
    created.item = item.id;
    await setMenuItemModifierGroups(owner, item.id, [group.id]);

    const findItem = (menu: Awaited<ReturnType<typeof getCustomerMenu>>) =>
      menu.flatMap((c) => c.items.map((i) => ({ ...i, categoryName: c.name }))).find((i) => i.id === item.id);

    const vi = findItem(await getCustomerMenu(owner.branch, "vi"));
    check("ลูกค้า VI: ชื่อเมนูเป็นเวียดนาม", vi?.name === "I18N Cơm thử", vi?.name);
    check("ลูกค้า VI: คำอธิบายเป็นเวียดนาม", vi?.description === "I18N Mô tả", `${vi?.description}`);
    check("ลูกค้า VI: ชื่อหมวดเป็นเวียดนาม", vi?.categoryName === "I18N Món thử", vi?.categoryName);

    const en = findItem(await getCustomerMenu(owner.branch, "en"));
    check("ลูกค้า EN: ชื่อหลัก", en?.name === "I18N Test rice" && en?.categoryName === "I18N Test dishes", `${en?.name} / ${en?.categoryName}`);

    const detail = await getCustomerMenuItem(owner.branch, item.id, "vi");
    const g = detail?.modifierGroups.find((x) => x.modifierGroup.id === group.id)?.modifierGroup;
    check("หน้าจาน VI: ชื่อเมนู", detail?.name === "I18N Cơm thử", detail?.name);
    check("หน้าจาน VI: ชื่อกลุ่มตัวเลือก", g?.name === "I18N Độ cay", g?.name);
    const names = g?.modifiers.map((m) => m.name) ?? [];
    check("หน้าจาน VI: ตัวเลือกที่แปลแล้ว", names.includes("I18N Không cay"), names.join(", "));
    check("หน้าจาน VI: ตัวเลือกที่ไม่มีคำแปล = ชื่อหลัก", names.includes("I18N Spicy"), names.join(", "));

    // ── ภาษาเฉพาะชื่อเมนูผ่านทางบันทึกเดิม → หน้าจานลูกค้า ─────────────────────
    await upsertMenuItem(owner, {
      id: item.id, name: "I18N Test rice", description: "I18N Description", categoryId: cat.id, stationCode: "HOT",
      imageUrl: null, basePriceText: "30000",
      translations: buildMenuTranslations({
        vi: { name: "I18N Cơm thử", description: "I18N Mô tả" },
        zh: { name: "I18N 试饭" },
        th: { name: "I18N ข้าวทดสอบ", description: "I18N คำอธิบาย" },
      }),
    });
    const viDetail = await getCustomerMenuItem(owner.branch, item.id, "en");
    check(
      "หน้าจาน: มีคำแปลเฉพาะจาน th, zh (เรียงตาม DISH_LANGUAGES)",
      viDetail?.dishTranslations.map((x) => x.lang).join(",") === "th,zh",
      viDetail?.dishTranslations.map((x) => x.lang).join(","),
    );
    check("หน้าจาน EN: ชื่อบนจอยังเป็นภาษาหลัก (ไม่แปลทั้งหน้า)", viDetail?.name === "I18N Test rice", viDetail?.name);
    const enStill = await getCustomerMenuItem(owner.branch, item.id, "vi");
    check("หน้าจาน VI: คำแปลเวียดนามไม่หายเมื่อเพิ่มภาษาอื่น", enStill?.name === "I18N Cơm thử", enStill?.name);

    // ── แปลด้วย AI: ด่านก่อนเรียก API (ไม่เสียเงิน · ไม่ต้องมีกุญแจ) ─────────────
    const kitchen = { ...owner, role: "KITCHEN" } as CurrentStaff;
    const denied = await translateDish(kitchen, { name: "Phở", description: null });
    check("AI แปล: ครัวไม่มีสิทธิ์ → cannot_edit_item", !denied.ok && denied.errorKey === "error.cannot_edit_item", denied.ok ? "ok" : denied.errorKey);
    const noName = await translateDish(owner, { name: "   ", description: "x" });
    check("AI แปล: ชื่อว่าง → ai_name_required", !noName.ok && noName.errorKey === "error.ai_name_required", noName.ok ? "ok" : noName.errorKey);
    const savedKeys = { key: process.env.ANTHROPIC_API_KEY, token: process.env.ANTHROPIC_AUTH_TOKEN };
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.ANTHROPIC_AUTH_TOKEN;
    const noKey = await translateDish(owner, { name: "Phở", description: null });
    if (savedKeys.key !== undefined) process.env.ANTHROPIC_API_KEY = savedKeys.key;
    if (savedKeys.token !== undefined) process.env.ANTHROPIC_AUTH_TOKEN = savedKeys.token;
    check("AI แปล: ไม่มีกุญแจ → ai_not_configured (ไม่ยิง API)", !noKey.ok && noKey.errorKey === "error.ai_not_configured", noKey.ok ? "ok" : noKey.errorKey);

    // ── 4. ไม่ส่ง = ไม่แตะ · null = ล้าง ──────────────────────────────────
    await upsertMenuItem(owner, {
      id: item.id, name: "I18N Test rice 2", description: "I18N Description", categoryId: cat.id, stationCode: "HOT",
      imageUrl: null, basePriceText: "30000",
    });
    const kept = await prisma.menuItem.findUniqueOrThrow({ where: { id: item.id } });
    check("แก้เมนูโดยไม่ส่ง translations = คำแปลเดิมอยู่", readMenuTranslation(kept.translations, "vi", "name") === "I18N Cơm thử");

    await upsertMenuItem(owner, {
      id: item.id, name: "I18N Test rice 2", description: "I18N Description", categoryId: cat.id, stationCode: "HOT",
      imageUrl: null, basePriceText: "30000", translations: null,
    });
    const cleared = await prisma.menuItem.findUniqueOrThrow({ where: { id: item.id } });
    check("ส่ง null = ล้างคำแปล", cleared.translations === null);
    const fallback = findItem(await getCustomerMenu(owner.branch, "vi"));
    check("ล้างแล้ว VI ตกกลับชื่อหลัก", fallback?.name === "I18N Test rice 2", fallback?.name);

    // ── 4ข. แก้ภาษาเดียวแล้วภาษาอื่นต้องอยู่ครบ (2026-12-22 · ฟอร์มหมวด/กลุ่มเคยลบชื่อลาวทิ้งตอนบันทึก) ──
    const nameOf = (row: { translations: unknown } | undefined, lang: "vi" | "lo") =>
      readMenuTranslation(row?.translations, lang, "name");
    await upsertCategory(owner, { id: cat.id, name: "I18N Test dishes", translations: { vi: { name: "EN1" }, lo: { name: "ລາວ1" } } });
    await upsertCategory(owner, { id: cat.id, name: "I18N Test dishes", translations: { vi: { name: "EN2" } } });
    const catKept = await prisma.menuCategory.findUniqueOrThrow({ where: { id: cat.id } });
    check("หมวด: แก้แค่ VI ชื่อลาวยังอยู่", nameOf(catKept, "vi") === "EN2" && nameOf(catKept, "lo") === "ລາວ1", JSON.stringify(catKept.translations));
    await upsertCategory(owner, { id: cat.id, name: "I18N Test dishes", translations: { lo: { name: "  " } } });
    const catBlank = await prisma.menuCategory.findUniqueOrThrow({ where: { id: cat.id } });
    check("หมวด: ช่องลาวว่าง = ลบเฉพาะลาว", nameOf(catBlank, "vi") === "EN2" && nameOf(catBlank, "lo") === null);

    const readGroup = () => prisma.modifierGroup.findUniqueOrThrow({ where: { id: group.id }, include: { modifiers: { orderBy: { sortOrder: "asc" } } } });
    const saveGroup = async (lang: "vi" | "lo", text: string) => {
      const current = await readGroup();
      await upsertModifierGroup(owner, {
        id: group.id, name: current.name, required: false, minSelect: 0, maxSelect: 1,
        translations: { [lang]: { name: text } },
        modifiers: current.modifiers.map((m) => ({ id: m.id, name: m.name, priceDeltaText: "0", translations: { [lang]: { name: text } } })),
      });
    };
    await saveGroup("lo", "ລາວ2");
    await saveGroup("vi", "EN3");
    const groupKept = await readGroup();
    check("กลุ่ม + ตัวเลือก: แก้แค่ VI ชื่อลาวยังอยู่ทุกแถว",
      [groupKept, ...groupKept.modifiers].every((row) => nameOf(row, "vi") === "EN3" && nameOf(row, "lo") === "ລາວ2"));

    // ── 5. ชื่อบรรทัดบนจอพนักงาน (ทาง ก · 2026-11-25) ─────────────────────
    // ค่าที่คาดหวังอ่านจาก translations ในฐาน ไม่เขียนชื่อไว้เอง (ชื่อเปลี่ยนตาม seed)
    const [seedItem, seedMod] = await Promise.all([
      prisma.menuItem.findUniqueOrThrow({ where: { id: "seed-item-krapao" } }),
      prisma.modifier.findUniqueOrThrow({ where: { id: "seed-mod-size-large" } }),
    ]);
    const staffLines = [
      { menuItemId: seedItem.id, modifierIds: [seedMod.id] },
      { menuItemId: "smoke-item-not-in-db", modifierIds: ["smoke-mod-not-in-db"] },
    ];
    const enNames = await staffLineNames(owner.branch.tenantId, staffLines, "vi");
    const viNames = await staffLineNames(owner.branch.tenantId, staffLines, "en");
    const enItem = readMenuTranslation(seedItem.translations, "vi", "name");
    const enMod = readMenuTranslation(seedMod.translations, "vi", "name");
    check("seed มีคำแปล VI ให้ทดสอบ (เทสต์นี้ต้องแปลได้จริง)", Boolean(enItem && enMod), `${enItem} · ${enMod}`);
    check("จอพนักงาน VI: ชื่อจาน = คำแปล", enNames.item(seedItem.id, seedItem.name) === enItem, enNames.item(seedItem.id, seedItem.name));
    check("จอพนักงาน VI: ตัวเลือก = คำแปล", enNames.modifier(seedMod.id, seedMod.name) === enMod, enNames.modifier(seedMod.id, seedMod.name));
    check("จอพนักงาน EN: ชื่อหลักจาก snapshot", viNames.item(seedItem.id, "SNAP") === "SNAP" && viNames.modifier(seedMod.id, "SNAPMOD") === "SNAPMOD");
    check(
      "จอพนักงาน VI: ไม่มีคำแปล = snapshot (ไม่มีช่องว่าง)",
      enNames.item("smoke-item-not-in-db", "SNAP") === "SNAP" && enNames.modifier("smoke-mod-not-in-db", "SNAPMOD") === "SNAPMOD",
    );
    const otherTenant = await staffLineNames("smoke-tenant-that-does-not-exist", staffLines, "vi");
    check("ไม่อ่านคำแปลข้ามเชน (tenantId อื่น = snapshot)", otherTenant.item(seedItem.id, "SNAP") === "SNAP");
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
