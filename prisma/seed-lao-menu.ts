import type { PrismaClient } from "../lib/generated/prisma/client";

/**
 * หมวดอาหารลาวของ LAORUM (2026-12-22 · ขั้นที่ 2 ของ archive/report/2026-12-21-next-steps-laorum.md)
 *
 * ที่มา: docs/menu/laorum-menu.md หมวด 1 · 2 · 4 · 7 — **เพิ่ม** จากเมนูเวียดนาม ไม่แทนที่
 * · ใช้ร่วมกันสองทาง: `prisma/seed.ts` (ฐานใหม่) และ `scripts/import-laorum-menu.ts` (ฐานที่มีข้อมูลแล้ว)
 * · id = `lao-item-<slug>` โดย slug = ชื่อไฟล์รูปในเอกสารเมนู (รูปมาทีหลัง → import-menu-photos.ts ใช้ id นี้เป็นชื่อไฟล์)
 * · จานเดียว + กลุ่ม "เลือกเนื้อ" แทนการแตกหลายจาน · ราคาทุกตัวเป็น **กีบเต็มจำนวน** (ผู้ใช้อนุมัติช่วงราคา 2026-12-22)
 * · ชื่อหลัก = เวียดนาม (ภาษาหลักของข้อมูล · ขึ้นตั๋วครัว) · `translations` = en + lo — **ภาษาลาวต้องให้คนลาวตรวจ**
 */
type Text = { vi: string; en: string; lo: string };

const CATEGORIES: { id: string; sortOrder: number; name: Text }[] = [
  { id: "lao-cat-breakfast", sortOrder: 6, name: { vi: "Bữa sáng Lào", en: "Lao breakfast", lo: "ອາຫານເຊົ້າ" } },
  { id: "lao-cat-classics", sortOrder: 7, name: { vi: "Món Lào", en: "Lao classics", lo: "ອາຫານລາວ" } },
  { id: "lao-cat-grill", sortOrder: 8, name: { vi: "Món nướng Lào", en: "Lao grill & BBQ", lo: "ປີ້ງ" } },
  { id: "lao-cat-dessert", sortOrder: 9, name: { vi: "Tráng miệng Lào", en: "Lao desserts", lo: "ຂອງຫວານລາວ" } },
];

const MEAT: Text = { vi: "Chọn thịt", en: "Choose your meat", lo: "ເລືອກຊີ້ນ" };
const SIZE: Text = { vi: "Chọn cỡ", en: "Choose a size", lo: "ເລືອກຂະໜາດ" };

const CHICKEN: Text = { vi: "Gà", en: "Chicken", lo: "ໄກ່" };
const PORK: Text = { vi: "Heo", en: "Pork", lo: "ໝູ" };
const BEEF: Text = { vi: "Bò", en: "Beef", lo: "ງົວ" };
const FISH: Text = { vi: "Cá", en: "Fish", lo: "ປາ" };

/** ทุกกลุ่มบังคับเลือก 1 · ตัวแรก = ส่วนต่าง 0 (ราคาบนการ์ดจึงเป็นราคาที่สั่งได้จริง) */
const GROUPS: { id: string; name: Text; options: [slug: string, name: Text, priceDelta: number][] }[] = [
  { id: "piak-sen", name: MEAT, options: [["chicken", CHICKEN, 0], ["pork", PORK, 0], ["beef", BEEF, 5_000]] },
  { id: "piak-khao", name: MEAT, options: [["chicken", CHICKEN, 0], ["pork", PORK, 0]] },
  { id: "feu", name: MEAT, options: [["beef", BEEF, 0], ["chicken", CHICKEN, 0]] },
  {
    id: "laap",
    name: MEAT,
    options: [
      ["beef", BEEF, 0],
      ["pork", PORK, 0],
      ["chicken", CHICKEN, 0],
      ["mushroom", { vi: "Nấm", en: "Mushroom", lo: "ເຫັດ" }, 0],
      ["duck", { vi: "Vịt", en: "Duck", lo: "ເປັດ" }, 10_000],
      ["fish", FISH, 10_000],
    ],
  },
  { id: "nam-tok", name: MEAT, options: [["beef", BEEF, 0], ["pork", PORK, 0]] },
  { id: "khao-poon", name: MEAT, options: [["chicken", CHICKEN, 0], ["fish", FISH, 0]] },
  {
    id: "eggs",
    name: { vi: "Kiểu trứng", en: "Egg style", lo: "ແບບໄຂ່" },
    options: [
      ["fried", { vi: "Ốp la", en: "Fried", lo: "ໄຂ່ດາວ" }, 0],
      ["boiled", { vi: "Luộc", en: "Boiled", lo: "ໄຂ່ຕົ້ມ" }, 0],
      ["omelette", { vi: "Chiên", en: "Omelette", lo: "ໄຂ່ຈືນ" }, 0],
    ],
  },
  {
    id: "sticky-rice",
    name: SIZE,
    options: [
      ["small", { vi: "Nhỏ", en: "Small", lo: "ນ້ອຍ" }, 0],
      ["large", { vi: "Lớn", en: "Large", lo: "ໃຫຍ່" }, 10_000],
    ],
  },
  {
    id: "ping-gai",
    name: SIZE,
    options: [
      ["half", { vi: "Nửa con", en: "Half", lo: "ເຄິ່ງໂຕ" }, 0],
      ["whole", { vi: "Nguyên con", en: "Whole", lo: "ໝົດໂຕ" }, 60_000],
    ],
  },
  {
    id: "wings",
    name: { vi: "Số lượng", en: "How many", lo: "ຈຳນວນ" },
    options: [
      ["5", { vi: "5 cái", en: "5 pcs", lo: "5 ຊິ້ນ" }, 0],
      ["10", { vi: "10 cái", en: "10 pcs", lo: "10 ຊິ້ນ" }, 35_000],
    ],
  },
  {
    id: "platter",
    name: SIZE,
    options: [
      ["2", { vi: "2 người", en: "For 2", lo: "ສຳລັບ 2 ຄົນ" }, 0],
      ["4", { vi: "4 người", en: "For 4", lo: "ສຳລັບ 4 ຄົນ" }, 180_000],
    ],
  },
];

/** กลุ่มระดับความเผ็ดเดิมของร้าน — ใช้ตัวเดียวกับเมนูเวียดนาม */
const SPICE = "seed-mg-spice";

type Dish = {
  slug: string;
  price: number;
  group?: string;
  /** [ชื่อ, คำอธิบาย] */
  vi: [string, string];
  en: [string, string];
  lo: [string, string];
};

const BREAKFAST: Dish[] = [
  { slug: "khao-piak-sen", price: 35_000, group: "piak-sen", vi: ["Bánh canh Lào (Khao Piak Sen)", "Sợi gạo tươi cắt tay, nước dùng sánh, tỏi phi."], en: ["Khao Piak Sen", "Hand-cut rice noodles in a silky broth with fried garlic."], lo: ["ເຂົ້າປຽກເສັ້ນ", "ເສັ້ນເຂົ້າສົດ ນ້ຳຊຸບເຂັ້ມຂຸ້ນ ໂຮຍກະທຽມຈືນ"] },
  { slug: "khao-piak-khao", price: 30_000, group: "piak-khao", vi: ["Cháo Lào (Khao Piak Khao)", "Cháo gạo mềm với gừng, hành lá và tỏi phi."], en: ["Lao Rice Porridge", "Soft rice porridge with ginger, spring onion and fried garlic."], lo: ["ເຂົ້າປຽກເຂົ້າ", "ເຂົ້າປຽກນຸ້ມໆ ໃສ່ຂີງ ຕົ້ນຫອມ ແລະ ກະທຽມຈືນ"] },
  { slug: "khao-jee-pate", price: 30_000, vi: ["Bánh mì pa-tê Lào", "Bánh mì giòn, pa-tê, chả Lào, đồ chua, tương ớt."], en: ["Lao Baguette with Pâté", "Crispy baguette, pâté, Lao ham, pickled vegetables, chili sauce."], lo: ["ເຂົ້າຈີ່ປາເຕ", "ເຂົ້າຈີ່ກອບ ປາເຕ ໝູຍໍ ສົ້ມຜັກ ແລະ ແຈ່ວໝາກເຜັດ"] },
  { slug: "khao-jee-khai", price: 30_000, group: "eggs", vi: ["Bánh mì trứng", "Bánh mì nóng dùng với trứng tùy chọn."], en: ["Eggs & Baguette", "Warm baguette with your eggs."], lo: ["ເຂົ້າຈີ່ໄຂ່", "ເຂົ້າຈີ່ອຸ່ນໆ ກັບໄຂ່ຕາມທີ່ມັກ"] },
  { slug: "khai-kata", price: 40_000, vi: ["Trứng chảo (Khai Kata)", "Trứng chảo nóng với lạp xưởng Lào, thịt heo băm và bánh mì."], en: ["Lao Skillet Eggs (Khai Kata)", "Eggs in a hot pan with Lao sausage, minced pork and baguette."], lo: ["ໄຂ່ກະທະ", "ໄຂ່ໃນກະທະຮ້ອນ ກັບໄສ້ອົ່ວ ໝູສັບ ແລະ ເຂົ້າຈີ່"] },
  { slug: "feu", price: 45_000, group: "feu", vi: ["Phở Lào (Feu)", "Phở kiểu Lào ăn kèm rau thơm tươi."], en: ["Lao Feu Noodle Soup", "Lao-style noodle soup with fresh herbs."], lo: ["ເຝີ", "ເຝີແບບລາວ ກິນກັບຜັກຫອມສົດ"] },
];

const CLASSICS: Dish[] = [
  { slug: "laap", price: 60_000, group: "laap", vi: ["Gỏi Laap", "Thịt băm trộn thính, chanh, bạc hà và ớt."], en: ["Laap", "Lao minced-meat salad with toasted rice, lime, mint and chili."], lo: ["ລາບ", "ຊີ້ນສັບຄົນເຂົ້າຂົ້ວ ໝາກນາວ ໃບຫອມລາບ ແລະ ໝາກເຜັດ"] },
  { slug: "nam-tok", price: 60_000, group: "nam-tok", vi: ["Gỏi thịt nướng Nam Tok", "Thịt nướng thái lát trộn thính, rau thơm và chanh."], en: ["Nam Tok", "Grilled sliced meat tossed with toasted rice, herbs and lime."], lo: ["ນ້ຳຕົກ", "ຊີ້ນປີ້ງຊອຍ ຄົນເຂົ້າຂົ້ວ ຜັກຫອມ ແລະ ໝາກນາວ"] },
  { slug: "suea-hong-hai", price: 70_000, vi: ["Bò nướng Suea Hong Hai", "Nạm bò nướng chấm sốt jeow Lào."], en: ["Weeping Tiger Beef", "Grilled beef brisket with Lao jeow dipping sauce."], lo: ["ເສືອຮ້ອງໄຫ້", "ຊີ້ນງົວປີ້ງ ຈ້ຳແຈ່ວລາວ"] },
  { slug: "tam-mak-hoong", price: 35_000, group: SPICE, vi: ["Gỏi đu đủ Lào", "Đu đủ xanh giã kiểu Lào với mắm padaek."], en: ["Tam Mak Hoong", "Pounded green papaya salad, Lao style with padaek."], lo: ["ຕຳໝາກຫຸ່ງ", "ຕຳໝາກຫຸ່ງແບບລາວ ໃສ່ປາແດກ"] },
  { slug: "tam-mak-taeng", price: 35_000, group: SPICE, vi: ["Gỏi dưa leo Lào", "Dưa leo giã với ớt, chanh và mắm."], en: ["Tam Mak Taeng", "Pounded cucumber salad."], lo: ["ຕຳໝາກແຕງ", "ຕຳໝາກແຕງ ໃສ່ໝາກເຜັດ ແລະ ໝາກນາວ"] },
  { slug: "tam-mak-thua", price: 35_000, group: SPICE, vi: ["Gỏi đậu đũa Lào", "Đậu đũa giã với ớt, chanh và mắm."], en: ["Tam Mak Thua", "Pounded long bean salad."], lo: ["ຕຳໝາກຖົ່ວ", "ຕຳໝາກຖົ່ວຍາວ ໃສ່ໝາກເຜັດ ແລະ ໝາກນາວ"] },
  { slug: "tam-sua", price: 35_000, group: SPICE, vi: ["Gỏi đu đủ trộn bún", "Gỏi đu đủ trộn với bún tươi."], en: ["Tam Sua", "Papaya salad mixed with rice vermicelli."], lo: ["ຕຳສົ້ວ", "ຕຳໝາກຫຸ່ງຄົນກັບເຂົ້າປຸ້ນ"] },
  { slug: "nam-khao", price: 45_000, vi: ["Gỏi cơm giòn (Naem Khao)", "Cơm chiên giòn trộn nem chua, rau thơm và đậu phộng."], en: ["Naem Khao", "Crispy rice ball salad with fermented pork, herbs and peanuts."], lo: ["ແໜມເຂົ້າ", "ເຂົ້າຈືນກອບ ຄົນສົ້ມໝູ ຜັກຫອມ ແລະ ຖົ່ວດິນ"] },
  { slug: "khao-poon", price: 45_000, group: "khao-poon", vi: ["Bún cà ri dừa (Khao Poon)", "Bún nước cốt dừa cà ri đỏ, ăn kèm rau tươi."], en: ["Khao Poon", "Rice vermicelli in red curry coconut broth with fresh greens."], lo: ["ເຂົ້າປຸ້ນ", "ເຂົ້າປຸ້ນນ້ຳກະທິ ກິນກັບຜັກສົດ"] },
  { slug: "or-lam", price: 65_000, vi: ["Bò hầm Luang Prabang (Or Lam)", "Bò hầm với cà tím, thì là và gỗ sakhan."], en: ["Or Lam", "Luang Prabang stew with beef, eggplant, dill and sakhan wood."], lo: ["ເອາະຫຼາມ", "ເອາະຫຼາມຫຼວງພະບາງ ຊີ້ນງົວ ໝາກເຂືອ ຜັກຊີ ແລະ ສະຄ້ານ"] },
  { slug: "kaeng-nor-mai", price: 55_000, vi: ["Canh măng Lào", "Canh măng với lá yanang và bí đỏ."], en: ["Bamboo Shoot Soup", "Lao bamboo shoot soup with yanang leaves and pumpkin."], lo: ["ແກງໜໍ່ໄມ້", "ແກງໜໍ່ໄມ້ໃສ່ນ້ຳຢານາງ ແລະ ໝາກອຶ"] },
  { slug: "mok-pa", price: 60_000, vi: ["Cá hấp lá chuối (Mok Pa)", "Cá hấp lá chuối với thì là và sả."], en: ["Mok Pa", "Fish steamed in banana leaf with dill and lemongrass."], lo: ["ໝົກປາ", "ປາໝົກໃບຕອງ ໃສ່ຜັກຊີ ແລະ ຫົວສິງໄຄ"] },
  { slug: "lao-beef-stew", price: 70_000, vi: ["Bò hầm Lào", "Bò hầm chậm trong nước dùng thảo mộc thanh."], en: ["Lao Beef Stew", "Slow-cooked beef in a light Lao herb broth."], lo: ["ຕົ້ມຊີ້ນງົວ", "ຊີ້ນງົວຕົ້ມເປື່ອຍ ໃນນ້ຳຕົ້ມສະໝຸນໄພ"] },
  { slug: "khao-niao", price: 10_000, group: "sticky-rice", vi: ["Xôi trắng (giỏ tre)", "Xôi nếp hấp trong giỏ tre."], en: ["Sticky Rice (basket)", "Steamed sticky rice in a bamboo basket."], lo: ["ເຂົ້າໜຽວ", "ເຂົ້າໜຽວໜຶ້ງໃນຕິບ"] },
  { slug: "jeow-set", price: 35_000, vi: ["Bộ ba sốt chấm Jeow", "Jeow bong, jeow cà chua và jeow cà tím, kèm rau."], en: ["Jeow Dip Trio", "Jeow bong, tomato jeow and eggplant jeow with vegetables."], lo: ["ແຈ່ວ", "ແຈ່ວບອງ ແຈ່ວໝາກເລັ່ນ ແລະ ແຈ່ວໝາກເຂືອ ກັບຜັກ"] },
];

const GRILL: Dish[] = [
  { slug: "ping-gai", price: 70_000, group: "ping-gai", vi: ["Gà nướng Lào", "Gà ướp sả tỏi, nướng than."], en: ["Lao Grilled Chicken", "Charcoal-grilled chicken marinated with lemongrass and garlic."], lo: ["ປີ້ງໄກ່", "ໄກ່ໝັກຫົວສິງໄຄ ແລະ ກະທຽມ ປີ້ງເຕົາຖ່ານ"] },
  { slug: "peek-gai-ping", price: 40_000, group: "wings", vi: ["Cánh gà nướng", "Cánh gà nướng than phủ sốt đậm đà."], en: ["Grilled Chicken Wings", "Sticky glazed wings off the charcoal."], lo: ["ປີກໄກ່ປີ້ງ", "ປີກໄກ່ປີ້ງເຕົາຖ່ານ ທາຊອດ"] },
  { slug: "kor-moo-yang", price: 65_000, vi: ["Nọng heo nướng", "Nọng heo mọng nước chấm sốt jeow."], en: ["Grilled Pork Neck", "Juicy pork neck with jeow sauce."], lo: ["ຄໍໝູປີ້ງ", "ຄໍໝູປີ້ງນຸ້ມໆ ກັບແຈ່ວ"] },
  { slug: "sin-ping", price: 70_000, vi: ["Bò nướng", "Bò nướng thái lát chấm sốt jeow."], en: ["Grilled Beef", "Grilled beef slices with jeow."], lo: ["ຊີ້ນງົວປີ້ງ", "ຊີ້ນງົວປີ້ງຊອຍ ກັບແຈ່ວ"] },
  { slug: "moo-ping", price: 30_000, vi: ["Heo nướng xiên", "Thịt heo xiên que nướng mặn ngọt."], en: ["Pork Skewers", "Sweet-savory grilled pork on sticks."], lo: ["ໝູປີ້ງໄມ້", "ໝູສຽບໄມ້ປີ້ງ ລົດຫວານເຄັມ"] },
  { slug: "sin-ping-mai", price: 35_000, vi: ["Bò nướng xiên", "Thịt bò xiên que nướng."], en: ["Beef Skewers", "Grilled beef on sticks."], lo: ["ຊີ້ນງົວປີ້ງໄມ້", "ຊີ້ນງົວສຽບໄມ້ປີ້ງ"] },
  { slug: "sai-oua", price: 40_000, vi: ["Lạp xưởng Lào (Sai Oua)", "Lạp xưởng heo Luang Prabang nhiều thảo mộc."], en: ["Lao Sausage (Sai Oua)", "Herb-packed Luang Prabang pork sausage."], lo: ["ໄສ້ອົ່ວ", "ໄສ້ອົ່ວໝູຫຼວງພະບາງ ໃສ່ຜັກຫອມ"] },
  { slug: "kung-ping", price: 120_000, vi: ["Tôm nướng", "Tôm sông nướng với sốt jeow hải sản."], en: ["Grilled Prawns", "River prawns with seafood jeow."], lo: ["ກຸ້ງປີ້ງ", "ກຸ້ງນ້ຳຈືດປີ້ງ ກັບແຈ່ວທະເລ"] },
  { slug: "ping-pa", price: 120_000, vi: ["Cá nướng muối", "Cá nguyên con nhồi sả, nướng muối."], en: ["Salt-crusted Grilled Fish", "Whole fish stuffed with lemongrass, grilled in salt."], lo: ["ປີ້ງປາ", "ປາທັງໂຕຍັດຫົວສິງໄຄ ປີ້ງເກືອ"] },
  { slug: "sii-krong-moo", price: 80_000, vi: ["Sườn heo nướng", "Sườn heo ướp kỹ nướng than."], en: ["Grilled Pork Ribs", "Slow-marinated ribs off the grill."], lo: ["ຊີ່ໂຄງໝູປີ້ງ", "ຊີ່ໂຄງໝູໝັກ ປີ້ງເຕົາຖ່ານ"] },
  { slug: "sam-san-ping", price: 60_000, vi: ["Ba chỉ heo nướng", "Ba chỉ heo nướng cạnh giòn."], en: ["Grilled Pork Belly", "Crispy-edged pork belly."], lo: ["ສາມຊັ້ນປີ້ງ", "ໝູສາມຊັ້ນປີ້ງ ຂອບກອບ"] },
  { slug: "het-ping", price: 30_000, vi: ["Nấm nướng", "Nấm nướng bơ tỏi."], en: ["Grilled Mushrooms", "Mushrooms with garlic butter."], lo: ["ເຫັດປີ້ງ", "ເຫັດປີ້ງເນີຍກະທຽມ"] },
  { slug: "phak-ping", price: 25_000, vi: ["Rau củ nướng", "Rau củ theo mùa nướng than."], en: ["Grilled Vegetables", "Seasonal vegetables off the grill."], lo: ["ຜັກປີ້ງ", "ຜັກຕາມລະດູການປີ້ງ"] },
  { slug: "bbq-platter", price: 220_000, group: "platter", vi: ["Mâm nướng thập cẩm", "Heo, bò, gà, lạp xưởng kèm xôi và jeow."], en: ["BBQ Mixed Platter", "Pork, beef, chicken and sausage with sticky rice and jeow."], lo: ["ຖາດປີ້ງລວມ", "ໝູ ງົວ ໄກ່ ໄສ້ອົ່ວ ກັບເຂົ້າໜຽວ ແລະ ແຈ່ວ"] },
  { slug: "laorum-mixed-grill", price: 250_000, vi: ["Đồ nướng đặc biệt LAORUM", "Các phần thịt ngon nhất, tôm và lạp xưởng."], en: ["LAORUM Signature Grill", "Chef's best cuts, prawns and sausage."], lo: ["ປີ້ງພິເສດ LAORUM", "ຊີ້ນສ່ວນດີທີ່ສຸດ ກຸ້ງ ແລະ ໄສ້ອົ່ວ"] },
];

const DESSERTS: Dish[] = [
  { slug: "khao-niao-mak-muang", price: 40_000, vi: ["Xôi xoài", "Xôi nước cốt dừa ngọt với xoài chín."], en: ["Mango Sticky Rice", "Sweet coconut sticky rice with ripe mango."], lo: ["ເຂົ້າໜຽວໝາກມ່ວງ", "ເຂົ້າໜຽວກະທິຫວານ ກັບໝາກມ່ວງສຸກ"] },
  { slug: "nam-van", price: 25_000, vi: ["Chè Lào (Nam Van)", "Chè nước cốt dừa với thạch và trái cây."], en: ["Nam Van", "Lao coconut milk dessert with jellies and fruit."], lo: ["ນ້ຳຫວານ", "ນ້ຳຫວານກະທິ ໃສ່ວຸ້ນ ແລະ ໝາກໄມ້"] },
  { slug: "lod-chong", price: 25_000, vi: ["Bánh lọt nước dừa", "Bánh lọt lá dứa trong nước cốt dừa ngọt."], en: ["Lod Chong", "Pandan jelly noodles in sweet coconut milk."], lo: ["ລອດຊ່ອງ", "ລອດຊ່ອງໃບເຕີຍ ໃນນ້ຳກະທິຫວານ"] },
  { slug: "sangkhaya", price: 30_000, vi: ["Bí đỏ hấp trứng dừa", "Trứng dừa hấp trong quả bí đỏ."], en: ["Pumpkin Custard", "Steamed coconut custard in pumpkin."], lo: ["ສັງຂະຫຍາ", "ສັງຂະຫຍາກະທິ ໜຶ້ງໃນໝາກອຶ"] },
  { slug: "khao-tom", price: 20_000, vi: ["Bánh nếp chuối Lào", "Nếp và chuối gói lá chuối."], en: ["Khao Tom", "Sticky rice and banana wrapped in banana leaf."], lo: ["ເຂົ້າຕົ້ມ", "ເຂົ້າໜຽວກັບກ້ວຍ ຫໍ່ໃບຕອງ"] },
  { slug: "kluay-ping", price: 20_000, vi: ["Chuối nướng", "Chuối nướng với caramel dừa."], en: ["Grilled Banana", "Grilled banana with coconut caramel."], lo: ["ກ້ວຍປີ້ງ", "ກ້ວຍປີ້ງ ລາດຄາຣາເມວໝາກພ້າວ"] },
];

const MENU: { categoryId: string; stationCode: string; dishes: Dish[] }[] = [
  { categoryId: "lao-cat-breakfast", stationCode: "HOT", dishes: BREAKFAST },
  { categoryId: "lao-cat-classics", stationCode: "HOT", dishes: CLASSICS },
  { categoryId: "lao-cat-grill", stationCode: "HOT", dishes: GRILL },
  { categoryId: "lao-cat-dessert", stationCode: "DESSERT", dishes: DESSERTS },
];

const names = (text: Text) => ({ en: { name: text.en }, lo: { name: text.lo } });
const groupIdOf = (key: string) => (key === SPICE ? SPICE : `lao-mg-${key}`);

/**
 * เขียนหมวดลาวทั้งชุดลงเมนูเชน — upsert ด้วย id คงที่ รันซ้ำได้
 * ⚠ รันซ้ำ = ทับชื่อ/ราคา/คำแปลที่แก้ในหลังร้าน (เหมือน seed) · **ไม่แตะ** รูปและสถานะขาย
 */
export async function writeLaoMenu(prisma: Pick<PrismaClient, "menuCategory" | "modifierGroup" | "modifier" | "menuItem" | "menuItemModifierGroup">, tenantId: string) {
  const owner = { tenantId, branchId: null };

  for (const { id, sortOrder, name } of CATEGORIES) {
    const data = { name: name.vi, sortOrder, translations: names(name) };
    await prisma.menuCategory.upsert({ where: { id }, update: data, create: { id, ...owner, ...data } });
  }

  for (const group of GROUPS) {
    const id = groupIdOf(group.id);
    const data = { name: group.name.vi, required: true, minSelect: 1, maxSelect: 1, translations: names(group.name) };
    await prisma.modifierGroup.upsert({ where: { id }, update: data, create: { id, ...owner, ...data } });

    for (const [sortOrder, [slug, name, priceDelta]] of group.options.entries()) {
      const modifierId = `lao-mod-${group.id}-${slug}`;
      const option = { name: name.vi, priceDelta, sortOrder, translations: names(name) };
      await prisma.modifier.upsert({
        where: { id: modifierId },
        update: option,
        create: { id: modifierId, ...owner, modifierGroupId: id, ...option },
      });
    }
  }

  let items = 0;

  for (const { categoryId, stationCode, dishes } of MENU) {
    for (const [index, dish] of dishes.entries()) {
      const id = `lao-item-${dish.slug}`;
      const data = {
        categoryId,
        stationCode,
        name: dish.vi[0],
        description: dish.vi[1],
        basePrice: dish.price,
        sortOrder: index + 1,
        translations: {
          en: { name: dish.en[0], description: dish.en[1] },
          lo: { name: dish.lo[0], description: dish.lo[1] },
        },
      };
      await prisma.menuItem.upsert({ where: { id }, update: data, create: { id, ...owner, ...data } });
      items += 1;

      if (dish.group) {
        const key = { menuItemId: id, modifierGroupId: groupIdOf(dish.group) };
        await prisma.menuItemModifierGroup.upsert({
          where: { menuItemId_modifierGroupId: key },
          update: {},
          create: { ...key, sortOrder: 0 },
        });
      }
    }
  }

  return { categories: CATEGORIES.length, groups: GROUPS.length, items };
}
