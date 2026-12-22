/**
 * Smoke test ของชั้นภาษา (i18n)
 *
 * **ไม่แตะ DB เลย** — ทุกอย่างในชั้นนี้เป็นฟังก์ชันบริสุทธิ์โดยตั้งใจ จึงทดสอบได้
 * โดยไม่ต้องมี request context (สคริปต์ smoke ไม่มี `cookies()` ให้เรียก)
 * นี่คือเหตุผลเดียวกับที่ `lib/server/*` ต้องคืน "คีย์" ไม่ใช่ "ประโยค":
 * ถ้าชั้นธุรกิจแปลเอง มันจะต้องอ่าน cookie แล้วเทสต์ชุดนี้ก็เขียนไม่ได้
 */
import { DICTIONARIES } from "@/lib/i18n/dictionaries";
import { en } from "@/lib/i18n/en";
import { lo } from "@/lib/i18n/lo";
import { DEFAULT_LOCALE, isLocale, LOCALES } from "@/lib/i18n/locales";
import { tCount, translate } from "@/lib/i18n/translate";
import { vi } from "@/lib/i18n/vi";
import { formatMoney } from "@/lib/money";
import { formatDateTime, formatDateTimeSeconds } from "@/lib/date-format";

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
  console.log("\n── 1. พจนานุกรมครบคู่ ────────────────────────────────────────\n");

  const viKeys = Object.keys(vi).sort();
  const enKeys = Object.keys(en).sort();

  check(
    "จำนวนคีย์เท่ากันทั้งสองภาษา",
    viKeys.length === enKeys.length,
    `vi ${viKeys.length} · en ${enKeys.length}`,
  );
  check("รายชื่อคีย์ตรงกันเป๊ะ", viKeys.join("|") === enKeys.join("|"));

  const viRecord = vi as Record<string, string>;
  const enRecord = en as Record<string, string>;

  check(
    "ไม่มีข้อความว่างหรือมีแต่ช่องว่าง",
    viKeys.every((key) => viRecord[key]?.trim() !== "") &&
      enKeys.every((key) => enRecord[key]?.trim() !== ""),
  );

  /**
   * คู่ .one/.other ต้องมาเป็นคู่เสมอ — ถ้ามีแค่ข้างเดียว tCount() จะไปหยิบคีย์
   * ที่ไม่มีอยู่จริงแล้วได้ undefined ซึ่ง tsc จับไม่ได้เพราะมันถูก cast
   */
  const lonelyPlurals = viKeys.filter((key) => {
    if (key.endsWith(".one")) return !viKeys.includes(`${key.slice(0, -4)}.other`);
    if (key.endsWith(".other")) return !viKeys.includes(`${key.slice(0, -6)}.one`);
    return false;
  });

  check("ทุกคีย์ .one มี .other คู่กันเสมอ", lonelyPlurals.length === 0, lonelyPlurals.join(", "));

  // lo.ts ยังแปลไม่ครบ (Partial) — ตรวจเท่าที่มี: คีย์มีจริง · {token} ตรงกับต้นฉบับ · ไม่มีอักษรไทยหลุดมา
  const loRecord = lo as Record<string, string>;
  const tokensOf = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
  const badLao = Object.entries(loRecord).filter(
    ([key, text]) =>
      viRecord[key] === undefined || text.trim() === "" || /[\u0E00-\u0E7F]/.test(text) || tokensOf(text) !== tokensOf(viRecord[key]),
  );
  check("ลาว: ทุกข้อความที่แปลแล้วใช้ได้ (คีย์ · token · ไม่ว่าง · ไม่มีอักษรไทย)", badLao.length === 0, badLao.length > 0 ? badLao.map(([key]) => key).join(", ") : `${Object.keys(loRecord).length}/${viKeys.length} คีย์`);

  console.log("\n── 2. isLocale / ค่าตั้งต้น ──────────────────────────────────\n");

  check("ค่าตั้งต้นคืออังกฤษ (ผู้ใช้ตัดสิน 2026-12-22)", DEFAULT_LOCALE === "en", DEFAULT_LOCALE);
  check("รู้จักสองภาษา", LOCALES.length === 2, LOCALES.join(","));
  check("isLocale ผ่านเฉพาะค่าที่รู้จัก", isLocale("vi") && isLocale("en"));
  check(
    "cookie ที่ผู้ใช้แก้มั่ว ๆ ไม่ผ่าน (ต้องตกกลับเป็นค่าตั้งต้น ไม่ใช่ 500)",
    !isLocale("th") && !isLocale("") && !isLocale(undefined) && !isLocale("VI") && !isLocale(1),
  );

  console.log("\n── 3. การแทนค่า {token} ──────────────────────────────────────\n");

  check(
    "แทนค่า token ได้",
    translate(vi, "salePoint.tableNamed", { name: "A1" }) === "Bàn A1",
    translate(vi, "salePoint.tableNamed", { name: "A1" }),
  );
  check(
    "อังกฤษได้คำของตัวเอง",
    translate(en, "salePoint.tableNamed", { name: "A1" }) === "Table A1",
    translate(en, "salePoint.tableNamed", { name: "A1" }),
  );
  check(
    "token ที่ไม่มีใน params ถูกปล่อยไว้ ไม่ throw",
    translate(vi, "salePoint.tableNamed", {}) === "Bàn {name}",
  );
  check("ไม่ส่ง params เลยก็ไม่พัง", translate(vi, "orderStatus.PAID") === "Đã thanh toán");
  check(
    "แทนได้หลาย token ในสตริงเดียว",
    translate(en, "salePoint.queued", { channel: "Takeaway", queue: 12 }) === "Takeaway #12",
    translate(en, "salePoint.queued", { channel: "Takeaway", queue: 12 }),
  );
  check(
    "ค่าที่เป็นตัวเลขถูกแปลงเป็นสตริงให้เอง",
    translate(vi, "salePoint.queued", { channel: "Mang đi", queue: 7 }) === "Mang đi #7",
  );

  console.log("\n── 4. เอกพจน์/พหูพจน์ ────────────────────────────────────────\n");

  check(
    "อังกฤษ 1 = เอกพจน์",
    tCount(en, "error.locked_out", 1) === "Too many failed attempts — try again in 1 minute",
    tCount(en, "error.locked_out", 1),
  );
  check(
    "อังกฤษ 5 = พหูพจน์",
    tCount(en, "error.locked_out", 5) === "Too many failed attempts — try again in 5 minutes",
    tCount(en, "error.locked_out", 5),
  );

  /**
   * เวียดนามไม่ผันรูปตามจำนวน — ประโยคต้องเหมือนกันทุกตัวอักษร "ยกเว้นตัวเลข"
   * เขียนแบบแทนตัวเลขด้วย N ก่อนเทียบ เพื่อไม่ให้เป็นการเทียบค่ากับตัวเอง
   */
  const vi1 = tCount(vi, "error.locked_out", 1);
  const vi5 = tCount(vi, "error.locked_out", 5);

  check(
    "เวียดนามใช้รูปเดียวกันทั้งสองจำนวน (ต่างกันแค่ตัวเลข)",
    vi1.replace("1", "N") === vi5.replace("5", "N"),
    `${vi1} / ${vi5}`,
  );
  check(
    "เวียดนามยังแทนจำนวนจริงลงไป ไม่ใช่ทิ้ง {count} ไว้",
    vi1.includes("1 phút") && vi5.includes("5 phút"),
    vi5,
  );
  check("0 ใช้รูปพหูพจน์ ไม่ใช่เอกพจน์", tCount(en, "error.locked_out", 0).endsWith("minutes"));

  console.log("\n── 5. ตารางภาษา + เงิน VND ───────────────────────────────────\n");

  check(
    "DICTIONARIES ครบทุกภาษาใน LOCALES",
    LOCALES.every((locale) => DICTIONARIES[locale] !== undefined),
  );
  check(
    "VND ไม่มีทศนิยม คั่นหลักพันด้วยจุด สัญลักษณ์อยู่ท้าย",
    formatMoney(45_000, "VND") === "45.000 ₫",
    formatMoney(45_000, "VND"),
  );
  check(
    "VND ต้องไม่ถูกฟอร์แมตแบบมีทศนิยม (45.000 ไม่ใช่ 45,000.00)",
    !formatMoney(45_000, "VND").includes(","),
    formatMoney(45_000, "VND"),
  );
  check(
    "เลขก้อนเดียวกันคนละสกุล = คนละมูลค่า (กันคนไปหาร 100 ที่อื่น)",
    formatMoney(45_000, "THB") === "฿450.00" && formatMoney(45_000, "VND") === "45.000 ₫",
    `${formatMoney(45_000, "THB")} vs ${formatMoney(45_000, "VND")}`,
  );

  console.log("\n── 6. คำศัพท์บนจอ (งาน UI ชิ้นที่ 1) ─────────────────────────\n");

  /**
   * หนึ่งความหมายหนึ่งคำ (spec 2026-09-24 หัวข้อ 3) — ตรวจที่พจนานุกรมเพราะทุกคำบนจอมาจากที่นี่
   * สาขาเรียก "nhà hàng" ยกเว้นถ้อยคำทางภาษี/ทะเบียนธุรกิจที่ต้องใช้คำตามกฎหมาย
   */
  const isLegalBranchWording = (key: string) =>
    key === "error.business_names_required" ||
    key === "admin.settings.branchName" ||
    key.startsWith("error.tax_id_invalid.");

  const viBranchWord = viKeys.filter(
    (key) => /chi nhánh/i.test(viRecord[key]) && !isLegalBranchWording(key),
  );
  check(
    "vi: สาขาเรียก nhà hàng (chi nhánh เหลือแค่ถ้อยคำกฎหมาย)",
    viBranchWord.length === 0,
    viBranchWord.join(", "),
  );

  const enBranchWord = enKeys.filter(
    // (?<!\{) — "{branch}" เป็นชื่อ param ไม่ใช่คำบนจอ
    (key) => /(?<!\{)\bbranch/i.test(enRecord[key]) && !isLegalBranchWording(key),
  );
  check(
    "en: สาขาเรียก restaurant (branch เหลือแค่ถ้อยคำกฎหมาย)",
    enBranchWord.length === 0,
    enBranchWord.join(", "),
  );

  /**
   * "máy" = เครื่องของร้าน (POS · จอครัว) · โทรศัพท์ของ **ลูกค้า** (ขั้นที่ 4) เรียก "thiết bị" ซึ่งเป็นคำที่ลูกค้าเข้าใจ
   * — ยกเว้นเฉพาะคีย์ที่พูดถึงเครื่องลูกค้า (`guest.*` · `admin.dash.guestDevices`)
   */
  const isGuestDeviceKey = (key: string) => key.startsWith("guest.") || key === "admin.dash.guestDevices";
  const viDeviceWord = viKeys.filter((key) => /thiết bị/i.test(viRecord[key]) && !isGuestDeviceKey(key));
  check("vi: เครื่องเรียก máy ไม่ใช่ thiết bị", viDeviceWord.length === 0, viDeviceWord.join(", "));

  /**
   * ใบที่พิมพ์ = "phiếu" เพราะ "hóa đơn" ในเวียดนามชวนให้เข้าใจเป็นใบกำกับภาษีตามกฎหมาย
   * ซึ่งระบบนี้ไม่ได้ออก · TAX_ABB เป็นชื่อทางการของเอกสารจึงยกเว้น
   */
  const receiptKeys = [
    "error.cannot_print_receipt",
    "error.cannot_browse_receipts",
    "error.receipt_not_found",
    "msg.business_saved",
    "audit.action.receipt_print",
    "admin.settings.timezone",
  ];
  const receiptAsBill = [
    ...receiptKeys,
    ...viKeys.filter((key) => key.startsWith("receipt.") && key !== "receipt.kind.TAX_ABB"),
  ].filter((key) => /hóa đơn/i.test(viRecord[key]));
  check("vi: ใบเสร็จเรียก phiếu ไม่ใช่ hóa đơn", receiptAsBill.length === 0, receiptAsBill.join(", "));

  /**
   * ฟีเจอร์ที่ยังไม่ทำ = ซ่อน ไม่เขียนบอกบนจอ · ข้อมูลภายในไม่ขึ้นจอทำงาน (spec หัวข้อ 2 และ 4)
   * รายการของที่ยังไม่ทำอยู่ที่ docs/admin/spec-vs-current.md ไม่ใช่บนจอ
   */
  const removedKeys = [
    "pos.module.todo",
    "pos.module.inventory",
    "pos.module.checkout",
    "pos.module.checkoutHint",
    "admin.nav.notBuilt",
    "admin.nav.notBuiltList",
    "admin.dash.notYet",
    "admin.reports.notYet",
    "pos.map.footer",
    "shift.noRefunds",
    "pos.header.code",
    "pos.subtitle.qr",
    "admin.access.full",
    "dev.chapters",
  ];
  const stillThere = removedKeys.filter((key) => key in viRecord || key in enRecord);
  check("คีย์ข้อความ dev/ฟีเจอร์ที่ยังไม่ทำถูกลบครบ", stillThere.length === 0, stillThere.join(", "));

  const chapterWord = [
    ...viKeys.map((key) => [key, viRecord[key]]),
    ...enKeys.map((key) => [key, enRecord[key]]),
  ]
    .filter(([, text]) => /chương|chapter|\bch\. ?\d/i.test(text))
    .map(([key]) => key);
  check("ไม่มีเลขบทของ e-book เหลือในข้อความ", chapterWord.length === 0, chapterWord.join(", "));

  /**
   * สถานี/จอทำอาหารเรียกให้กว้างกว่า "ครัว" (feedback อาจารย์ ขั้นที่ 3) — ร้านชานม/เบเกอรี่ไม่มี "bếp"
   * ชื่อสถานีที่ร้านตั้งเอง ("Bếp nóng") เป็นข้อมูล ไม่อยู่ในพจนานุกรม จึงไม่โดนกฎนี้
   */
  const kitchenVi = viKeys.filter((key) => /bếp/i.test(viRecord[key]));
  check("vi: ไม่มีคำว่า bếp (ใช้ chế biến)", kitchenVi.length === 0, `${kitchenVi.length} คีย์`);
  const kitchenEn = enKeys.filter((key) => /kitchen/i.test(enRecord[key]));
  check("en: ไม่มีคำว่า kitchen (ใช้ prep)", kitchenEn.length === 0, `${kitchenEn.length} คีย์`);

  // ── รูปแบบวันที่เดียวทั้งจอพนักงาน dd/MM/yyyy HH:mm (2026-12-21) — ไม่ขึ้นกับภาษา/locale ของเครื่อง ──
  const sample = new Date("2026-11-08T07:20:05Z");
  check("วันที่ = dd/MM/yyyy HH:mm ตามเวลาร้าน", formatDateTime(sample, "Asia/Ho_Chi_Minh") === "08/11/2026 14:20", formatDateTime(sample, "Asia/Ho_Chi_Minh"));
  check("ใช้ 24 ชม. แม้เที่ยงคืน", formatDateTime(new Date("2026-11-07T17:00:00Z"), "Asia/Ho_Chi_Minh") === "08/11/2026 00:00", formatDateTime(new Date("2026-11-07T17:00:00Z"), "Asia/Ho_Chi_Minh"));
  check("แบบมีวินาที (บันทึกระบบ)", formatDateTimeSeconds(sample, "Asia/Ho_Chi_Minh") === "08/11/2026 14:20:05", formatDateTimeSeconds(sample, "Asia/Ho_Chi_Minh"));

  console.log(`\nรวม ${passed + failed} เคส — PASS ${passed} · FAIL ${failed}\n`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
