import "dotenv/config";

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "../lib/generated/prisma/client";
import { hashPin } from "../lib/server/pin";
import { DOCUMENT_SERIES } from "../lib/receipt";
import { DISH_TRANSLATIONS } from "./seed-dish-translations";
import { writeLaoMenu } from "./seed-lao-menu";
import { LAO_BRANCH_NAMES, LAO_CATEGORY_NAMES, LAO_GROUP_NAMES, LAO_MODIFIER_NAMES } from "./seed-lao-names";

/**
 * Seed สำหรับ dev — 1 เชน 2 สาขา (เมนูเป็นของเชน ทั้งสองร้านใช้ร่วมกัน · Q7 ไม่มีสถานี DESSERT จึงขายของหวานไม่ได้)
 * ให้บทที่ 6-9 มีข้อมูลจริงให้เรนเดอร์ตั้งแต่บรรทัดแรก
 *
 * ใช้ upsert ด้วย id คงที่ทุกจุด สั่ง `npm run db:seed` ซ้ำกี่รอบก็ได้ผลเหมือนเดิม
 * ไม่ห่อ $transaction เพราะไม่ใช่ธุรกรรมทางธุรกิจที่ต้อง atomic — ถ้าพังกลางทาง
 * สั่งซ้ำได้เลย (ต่างจากการย้าย/รวมโต๊ะในบทที่ 9 ที่ต้องเป็น transaction เดียวจริง ๆ)
 *
 * ── ร้านในเวียงจันทน์ ราคาเป็นกีบ (2026-12-22 · เดิมเป็นดอง ตัวเลขเท่าเดิม) ──────────────────────
 * ข้อมูลเมนูเป็นภาษาเวียดนามภาษาเดียว (เป็น "ข้อมูล" ไม่ใช่ "กรอบ" — ไม่แปลตามปุ่ม)
 * **id ทุกตัวคงเดิม** แม้ชื่อ id จะมาจากเมนูไทยชุดก่อน (seed-item-krapao ฯลฯ)
 * เพราะสคริปต์ smoke และเครื่องมือ dev อ้างถึง id พวกนี้ตรง ๆ
 */
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const STATIONS = [
  { id: "seed-station-hot", code: "HOT", name: "Bếp nóng", sortOrder: 1 },
  { id: "seed-station-bar", code: "BAR", name: "Quầy pha chế", sortOrder: 2 },
  { id: "seed-station-dessert", code: "DESSERT", name: "Bếp bánh", sortOrder: 3 },
];

/**
 * หมวดเมนู — `sortOrder` เป็นแค่ลำดับแสดงผล ไม่มี unique constraint
 * และไม่มีอะไรอ้างถึงค่าตัวเลขนี้
 */
const CATEGORIES = [
  { id: "seed-cat-rice", name: "Món chính", sortOrder: 1 },
  { id: "seed-cat-soup", name: "Phở & Bún", sortOrder: 2 },
  { id: "seed-cat-appetizer", name: "Món khai vị", sortOrder: 3 },
  { id: "seed-cat-drink", name: "Đồ uống", sortOrder: 4 },
  { id: "seed-cat-dessert", name: "Tráng miệng", sortOrder: 5 },
];

/**
 * ⚠ ราคาทุกค่าเป็น **กีบเต็มจำนวน** — LAK ไม่มีหน่วยย่อย `45000` คือ `₭45,000`
 * ไม่ใช่ ₭450 (ดู minorUnitsPerMajor ใน lib/money.ts) ห้ามมีเศษแบบสตางค์เด็ดขาด
 *
 * ⚠ `sortOrder` ของตัวเลือกมาจาก **ลำดับในอาร์เรย์** (loop ใช้ index)
 * การแทรกตัวเลือกใหม่กลางอาร์เรย์จึงเลื่อนเลขของตัวที่อยู่ถัดไป — ตัวเลือกที่
 * เพิ่มทีหลังจึงต่อท้ายเสมอ เพื่อไม่ให้ลำดับที่พนักงานคุ้นเคยสลับที่
 */
const MODIFIER_GROUPS = [
  {
    id: "seed-mg-spice",
    name: "Độ cay",
    required: true,
    minSelect: 1,
    maxSelect: 1,
    modifiers: [
      { id: "seed-mod-spice-none", name: "Không cay", priceDelta: 0 },
      { id: "seed-mod-spice-mild", name: "Ít cay", priceDelta: 0 },
      { id: "seed-mod-spice-medium", name: "Cay vừa", priceDelta: 0 },
      { id: "seed-mod-spice-hot", name: "Cay nhiều", priceDelta: 0 },
    ],
  },
  {
    id: "seed-mg-size",
    name: "Kích cỡ",
    required: true,
    minSelect: 1,
    maxSelect: 1,
    modifiers: [
      { id: "seed-mod-size-regular", name: "Thường", priceDelta: 0 },
      { id: "seed-mod-size-large", name: "Lớn", priceDelta: 10_000 },
    ],
  },
  {
    id: "seed-mg-sweetness",
    name: "Độ ngọt",
    required: true,
    minSelect: 1,
    maxSelect: 1,
    modifiers: [
      { id: "seed-mod-sweet-0", name: "Không đường", priceDelta: 0 },
      { id: "seed-mod-sweet-50", name: "Ít ngọt", priceDelta: 0 },
      { id: "seed-mod-sweet-100", name: "Ngọt vừa", priceDelta: 0 },
      { id: "seed-mod-sweet-150", name: "Ngọt nhiều", priceDelta: 0 },
    ],
  },
  {
    id: "seed-mg-topping",
    name: "Thêm topping",
    required: false,
    minSelect: 0,
    maxSelect: 3,
    modifiers: [
      { id: "seed-mod-top-egg", name: "Trứng ốp la", priceDelta: 10_000 },
      { id: "seed-mod-top-rice", name: "Thêm cơm", priceDelta: 5_000 },
      { id: "seed-mod-top-cheese", name: "Phô mai", priceDelta: 10_000 },
      { id: "seed-mod-top-chicken", name: "Thêm gà", priceDelta: 20_000 },
      { id: "seed-mod-top-shrimp", name: "Thêm tôm", priceDelta: 25_000 },
    ],
  },
  {
    /**
     * "Không thịt" (−10.000) เป็นส่วนต่างติดลบตัวเดียวของ seed — เก็บไว้เพื่อให้เส้นทาง `priceDelta < 0` ถูกเดินจริงทุกครั้งที่ทดสอบ
     * · ย้ายออกจาก "Thêm topping" มาเป็นกลุ่มของตัวเอง (2026-12-21 · รีวิว UI: "เอาออก" ไม่ใช่ "ของเพิ่ม") — id ตัวเลือกเดิม
     */
    id: "seed-mg-remove",
    name: "Bỏ bớt",
    required: false,
    minSelect: 0,
    maxSelect: 1,
    modifiers: [{ id: "seed-mod-top-nomeat", name: "Không thịt", priceDelta: -10_000 }],
  },
  {
    id: "seed-mg-dessert-topping",
    name: "Topping tráng miệng",
    required: false,
    minSelect: 0,
    maxSelect: 3,
    modifiers: [
      { id: "seed-mod-dtop-whipped", name: "Kem tươi", priceDelta: 10_000 },
      { id: "seed-mod-dtop-chocolate", name: "Sốt sô-cô-la", priceDelta: 5_000 },
      { id: "seed-mod-dtop-condensed", name: "Sữa đặc", priceDelta: 5_000 },
      { id: "seed-mod-dtop-banana", name: "Chuối", priceDelta: 10_000 },
      { id: "seed-mod-dtop-icecream", name: "Kem viên", priceDelta: 15_000 },
    ],
  },
];

/**
 * ชื่อ/คำอธิบายภาษาอังกฤษของเมนู dev (2026-09-28 · ผู้ใช้กด EN บนมือถือแล้วชื่อเมนูยังเป็นเวียดนาม — คอลัมน์ `translations` ว่างทุกแถว)
 * ผูกด้วย id · ชื่อหลัก (`name`) ยังเป็นเวียดนามและเป็นค่าที่ snapshot ลงบิล/ตั๋วครัว · จออ่านผ่าน `localizedMenuText()` เท่านั้น
 * id ที่ไม่มีในนี้ = ไม่มีคำแปล (จอใช้ชื่อหลัก)
 */
const MENU_EN: Record<string, { name: string; description?: string }> = {
  "seed-cat-rice": { name: "Main dishes" },
  "seed-cat-soup": { name: "Phở & noodle soups" },
  "seed-cat-appetizer": { name: "Starters" },
  "seed-cat-drink": { name: "Drinks" },
  "seed-cat-dessert": { name: "Desserts" },

  "seed-mg-spice": { name: "Spice level" },
  "seed-mg-size": { name: "Size" },
  "seed-mg-sweetness": { name: "Sweetness" },
  "seed-mg-topping": { name: "Extra toppings" },
  "seed-mg-remove": { name: "Leave out" },
  "seed-mg-dessert-topping": { name: "Dessert toppings" },

  "seed-mod-spice-none": { name: "Not spicy" },
  "seed-mod-spice-mild": { name: "Mild" },
  "seed-mod-spice-medium": { name: "Medium" },
  "seed-mod-spice-hot": { name: "Hot" },
  "seed-mod-size-regular": { name: "Regular" },
  "seed-mod-size-large": { name: "Large" },
  "seed-mod-sweet-0": { name: "No sugar" },
  "seed-mod-sweet-50": { name: "Less sweet" },
  "seed-mod-sweet-100": { name: "Normal sweet" },
  "seed-mod-sweet-150": { name: "Extra sweet" },
  "seed-mod-top-egg": { name: "Fried egg" },
  "seed-mod-top-rice": { name: "Extra rice" },
  "seed-mod-top-nomeat": { name: "No meat" },
  "seed-mod-top-cheese": { name: "Cheese" },
  "seed-mod-top-chicken": { name: "Extra chicken" },
  "seed-mod-top-shrimp": { name: "Extra shrimp" },
  "seed-mod-dtop-whipped": { name: "Whipped cream" },
  "seed-mod-dtop-chocolate": { name: "Chocolate sauce" },
  "seed-mod-dtop-condensed": { name: "Condensed milk" },
  "seed-mod-dtop-banana": { name: "Banana" },
  "seed-mod-dtop-icecream": { name: "Ice cream scoop" },

  "seed-item-krapao": {
    name: "Broken rice with grilled pork chop",
    description: "Charcoal-grilled pork chop with broken rice, pickles and dipping fish sauce.",
  },
  "seed-item-fried-rice": {
    name: "Seafood fried rice",
    description: "Fried rice with shrimp, squid and egg, topped with crispy shallots.",
  },
  "seed-item-chicken-fried-rice": {
    name: "Hội An chicken rice",
    description: "Rice cooked in chicken broth, with shredded chicken, Vietnamese coriander and onion.",
  },
  "seed-item-garlic-pork-rice": {
    name: "Caramelised pork & egg with rice",
    description: "Pork belly braised in coconut water with duck eggs, served with pickled mustard greens.",
  },
  "seed-item-thai-omelette-rice": {
    name: "Egg fried rice",
    description: "Simple egg fried rice, fluffy and fragrant.",
  },
  "seed-item-chicken-cashew": {
    name: "Lemongrass chilli chicken",
    description: "Wok-fried chicken with lemongrass and chilli, served with steamed rice.",
  },
  "seed-item-pad-thai-shrimp": {
    name: "Seafood stir-fried noodles",
    description: "Crispy egg noodles with shrimp, squid and greens.",
  },
  "seed-item-chicken-basil-fried-rice": {
    name: "Yangzhou fried rice",
    description: "Fried rice with Chinese sausage, shrimp, green peas and egg.",
  },
  "seed-item-tomyum": {
    name: "Rare beef phở",
    description: "Soft rice noodles and rare beef in a bone broth simmered for eight hours.",
  },
  "seed-item-clear-tomyum": {
    name: "Chicken phở",
    description: "Shredded free-range chicken in a clear, light broth.",
  },
  "seed-item-tom-kha-gai": {
    name: "Huế spicy beef noodle soup",
    description: "Thick rice noodles, pork hock and beef in a rich lemongrass-chilli broth.",
  },
  "seed-item-green-curry-chicken": {
    name: "Hanoi grilled pork with noodles",
    description: "Charcoal-grilled pork patties, fresh vermicelli, herbs and sweet-sour dipping sauce.",
  },
  "seed-item-red-curry-chicken": {
    name: "Chicken curry",
    description: "Chicken curry with coconut milk and sweet potato, served with bread.",
  },
  "seed-item-fried-spring-rolls": {
    name: "Fried spring rolls",
    description: "Crispy rolls filled with pork, glass noodles and wood-ear mushroom.",
  },
  "seed-item-chicken-wings": {
    name: "Fish sauce chicken wings",
    description: "Crispy fried wings glazed with garlic fish sauce.",
  },
  "seed-item-fried-tofu": {
    name: "Fresh shrimp & pork rolls",
    description: "Rice paper rolls with shrimp, pork, vermicelli and herbs, with peanut dipping sauce.",
  },
  "seed-item-shrimp-cakes": {
    name: "Shrimp paste on sugarcane",
    description: "Grilled shrimp paste wrapped around sugarcane sticks.",
  },
  "seed-item-french-fries": { name: "French fries", description: "Crispy fries with a sprinkle of salt." },
  "seed-item-thai-tea": {
    name: "Iced milk coffee",
    description: "Phin-dripped coffee with condensed milk, poured over ice.",
  },
  "seed-item-water": { name: "Mineral water" },
  "seed-item-thai-green-tea": {
    name: "Peach, orange & lemongrass tea",
    description: "Cold-brewed black tea with peach slices, fresh orange and lemongrass.",
  },
  "seed-item-iced-coffee": { name: "Iced black coffee", description: "Pure phin-dripped coffee, strong and aromatic." },
  "seed-item-lemon-tea": { name: "Lime tea", description: "Green tea with fresh lime, served chilled." },
  "seed-item-lime-soda": { name: "Lime soda", description: "Fresh lime soda with mint leaves." },
  "seed-item-coke": { name: "Coca-Cola" },
  "seed-item-orange-juice": { name: "Fresh orange juice", description: "Oranges squeezed fresh every day." },
  "seed-item-bingsu": {
    name: "Three-colour sweet soup",
    description: "Mung bean, red bean, pandan jelly and coconut milk over shaved ice.",
  },
  "seed-item-mango-sticky-rice": {
    name: "Almond milk jelly dessert",
    description: "Almond milk jelly with longan and lychee in light syrup.",
  },
  "seed-item-coconut-ice-cream": {
    name: "Coconut ice cream",
    description: "Chilled coconut ice cream served in a whole coconut.",
  },
  "seed-item-thai-tea-toast": {
    name: "Crème caramel",
    description: "Egg and milk flan with caramel and a touch of coffee.",
  },
  "seed-item-banana-roti": {
    name: "Grilled banana with coconut milk",
    description: "Grilled banana topped with coconut milk and roasted peanuts.",
  },
};

/** ค่าที่เขียนลงคอลัมน์ `translations` — รูปเดียวกับ `buildMenuTranslations()` ใน `lib/menu-i18n.ts` */
function menuEn(id: string) {
  const en = MENU_EN[id];
  return en ? { en } : undefined;
}

/** คำแปลของหมวด/กลุ่ม/ตัวเลือก = อังกฤษ + ลาว (`seed-lao-names.ts`) */
function menuEnLo(id: string) {
  const lao = LAO_CATEGORY_NAMES[id] ?? LAO_GROUP_NAMES[id] ?? LAO_MODIFIER_NAMES[id];
  return { ...menuEn(id), ...(lao ? { lo: { name: lao } } : {}) };
}

/** คำแปลของ "จาน" = อังกฤษ + ไทย/ลาว/จีน/เกาหลี (`seed-dish-translations.ts` · 2026-11-07) */
function menuItemTranslations(id: string) {
  const merged = { ...menuEn(id), ...DISH_TRANSLATIONS[id] };
  return Object.keys(merged).length > 0 ? merged : undefined;
}

const MENU_ITEMS = [
  // ── Món chính ────────────────────────────────────────────────────────────
  {
    id: "seed-item-krapao",
    categoryId: "seed-cat-rice",
    stationCode: "HOT",
    name: "Cơm tấm sườn nướng",
    description: "Sườn heo nướng than, ăn kèm cơm tấm, đồ chua và nước mắm pha.",
    basePrice: 65_000,
    sortOrder: 1,
    groupIds: ["seed-mg-spice", "seed-mg-size", "seed-mg-topping", "seed-mg-remove"],
  },
  {
    id: "seed-item-fried-rice",
    categoryId: "seed-cat-rice",
    stationCode: "HOT",
    name: "Cơm chiên hải sản",
    description: "Cơm chiên với tôm, mực và trứng, thơm mùi hành phi.",
    basePrice: 85_000,
    sortOrder: 2,
    groupIds: ["seed-mg-size", "seed-mg-topping", "seed-mg-remove"],
  },
  {
    id: "seed-item-chicken-fried-rice",
    categoryId: "seed-cat-rice",
    stationCode: "HOT",
    name: "Cơm gà Hội An",
    description: "Cơm nấu nước luộc gà, gà xé trộn rau răm và hành tây.",
    basePrice: 65_000,
    sortOrder: 3,
    groupIds: ["seed-mg-size"],
  },
  {
    id: "seed-item-garlic-pork-rice",
    categoryId: "seed-cat-rice",
    stationCode: "HOT",
    name: "Cơm thịt kho trứng",
    description: "Thịt ba chỉ kho nước dừa với trứng vịt, ăn kèm dưa cải.",
    basePrice: 60_000,
    sortOrder: 4,
    groupIds: ["seed-mg-size", "seed-mg-topping", "seed-mg-remove"],
  },
  {
    id: "seed-item-thai-omelette-rice",
    categoryId: "seed-cat-rice",
    stationCode: "HOT",
    name: "Cơm chiên trứng",
    description: "Cơm chiên trứng đơn giản, hạt cơm tơi và thơm.",
    basePrice: 45_000,
    sortOrder: 5,
    groupIds: ["seed-mg-topping"],
  },
  {
    id: "seed-item-chicken-cashew",
    categoryId: "seed-cat-rice",
    stationCode: "HOT",
    name: "Gà xào sả ớt",
    description: "Gà xào lửa lớn với sả và ớt, ăn kèm cơm trắng.",
    basePrice: 75_000,
    sortOrder: 6,
    groupIds: ["seed-mg-spice"],
  },
  {
    id: "seed-item-pad-thai-shrimp",
    categoryId: "seed-cat-rice",
    stationCode: "HOT",
    name: "Mì xào hải sản",
    description: "Mì trứng xào giòn với tôm, mực và rau cải.",
    basePrice: 80_000,
    sortOrder: 7,
    groupIds: ["seed-mg-spice", "seed-mg-topping"],
  },
  {
    id: "seed-item-chicken-basil-fried-rice",
    categoryId: "seed-cat-rice",
    stationCode: "HOT",
    name: "Cơm chiên Dương Châu",
    description: "Cơm chiên lạp xưởng, tôm, đậu Hà Lan và trứng.",
    basePrice: 60_000,
    sortOrder: 8,
    groupIds: ["seed-mg-size", "seed-mg-spice"],
  },

  // ── Phở & Bún ────────────────────────────────────────────────────────────
  {
    id: "seed-item-tomyum",
    categoryId: "seed-cat-soup",
    stationCode: "HOT",
    name: "Phở bò tái",
    description: "Bánh phở mềm, thịt bò tái chín trong nước dùng xương hầm tám tiếng.",
    basePrice: 65_000,
    sortOrder: 1,
    groupIds: ["seed-mg-spice", "seed-mg-size"],
  },
  {
    id: "seed-item-clear-tomyum",
    categoryId: "seed-cat-soup",
    stationCode: "HOT",
    name: "Phở gà",
    description: "Phở gà ta xé, nước dùng trong và thanh.",
    basePrice: 60_000,
    sortOrder: 2,
    groupIds: ["seed-mg-size", "seed-mg-spice"],
  },
  {
    id: "seed-item-tom-kha-gai",
    categoryId: "seed-cat-soup",
    stationCode: "HOT",
    name: "Bún bò Huế",
    description: "Bún sợi to, giò heo và bò trong nước dùng sả ớt đậm vị.",
    basePrice: 70_000,
    sortOrder: 3,
    groupIds: ["seed-mg-size", "seed-mg-spice"],
  },
  {
    id: "seed-item-green-curry-chicken",
    categoryId: "seed-cat-soup",
    stationCode: "HOT",
    name: "Bún chả Hà Nội",
    description: "Chả nướng than hoa, bún tươi, rau sống và nước chấm chua ngọt.",
    basePrice: 65_000,
    sortOrder: 4,
    groupIds: ["seed-mg-spice"],
  },
  {
    id: "seed-item-red-curry-chicken",
    categoryId: "seed-cat-soup",
    stationCode: "HOT",
    name: "Cà ri gà",
    description: "Cà ri gà nước cốt dừa với khoai lang, ăn kèm bánh mì.",
    basePrice: 75_000,
    sortOrder: 5,
    groupIds: ["seed-mg-spice"],
  },

  // ── Món khai vị ──────────────────────────────────────────────────────────
  {
    id: "seed-item-fried-spring-rolls",
    categoryId: "seed-cat-appetizer",
    stationCode: "HOT",
    name: "Chả giò",
    description: "Chả giò chiên giòn nhân thịt, miến và mộc nhĩ.",
    basePrice: 45_000,
    sortOrder: 1,
    groupIds: ["seed-mg-topping"],
  },
  {
    id: "seed-item-chicken-wings",
    categoryId: "seed-cat-appetizer",
    stationCode: "HOT",
    name: "Cánh gà chiên nước mắm",
    description: "Cánh gà chiên giòn áo nước mắm tỏi.",
    basePrice: 65_000,
    sortOrder: 2,
    groupIds: ["seed-mg-spice"],
  },
  {
    id: "seed-item-fried-tofu",
    categoryId: "seed-cat-appetizer",
    stationCode: "HOT",
    name: "Gỏi cuốn tôm thịt",
    description: "Bánh tráng cuốn tôm, thịt, bún và rau thơm, chấm tương đậu phộng.",
    basePrice: 45_000,
    sortOrder: 3,
    groupIds: ["seed-mg-topping"],
  },
  {
    id: "seed-item-shrimp-cakes",
    categoryId: "seed-cat-appetizer",
    stationCode: "HOT",
    name: "Chạo tôm",
    description: "Chả tôm quấn mía nướng thơm.",
    basePrice: 55_000,
    sortOrder: 4,
    groupIds: ["seed-mg-topping"],
  },
  {
    id: "seed-item-french-fries",
    categoryId: "seed-cat-appetizer",
    stationCode: "HOT",
    name: "Khoai tây chiên",
    description: "Khoai tây chiên giòn, rắc muối.",
    basePrice: 35_000,
    sortOrder: 5,
    groupIds: ["seed-mg-size"],
  },

  // ── Đồ uống ──────────────────────────────────────────────────────────────
  {
    id: "seed-item-thai-tea",
    categoryId: "seed-cat-drink",
    stationCode: "BAR",
    name: "Cà phê sữa đá",
    description: "Cà phê phin pha với sữa đặc, rót trên đá.",
    basePrice: 29_000,
    sortOrder: 1,
    groupIds: ["seed-mg-sweetness", "seed-mg-size"],
  },
  {
    id: "seed-item-water",
    categoryId: "seed-cat-drink",
    // ไม่ผูกสถานี = หยิบจากตู้เย็นหน้าร้านได้เลย ไม่ต้องขึ้นจอครัว
    // (นี่คือ "No Kitchen Station" ของสเปก — เป็น stationId: null ไม่ใช่แถวใน Station
    //  สร้างเป็นสถานีจริงเมื่อไหร่ น้ำขวดจะไปโผล่บนจอครัวแล้วค้างอยู่ตรงนั้น)
    stationCode: null,
    name: "Nước suối",
    description: null,
    basePrice: 15_000,
    sortOrder: 2,
    groupIds: [],
  },
  {
    id: "seed-item-thai-green-tea",
    categoryId: "seed-cat-drink",
    stationCode: "BAR",
    name: "Trà đào cam sả",
    description: "Trà đen ủ lạnh với đào miếng, cam tươi và sả.",
    basePrice: 45_000,
    sortOrder: 3,
    groupIds: ["seed-mg-size", "seed-mg-sweetness"],
  },
  {
    id: "seed-item-iced-coffee",
    categoryId: "seed-cat-drink",
    stationCode: "BAR",
    name: "Cà phê đen đá",
    description: "Cà phê phin nguyên chất, đậm và thơm.",
    basePrice: 25_000,
    sortOrder: 4,
    groupIds: ["seed-mg-size", "seed-mg-sweetness"],
  },
  {
    id: "seed-item-lemon-tea",
    categoryId: "seed-cat-drink",
    stationCode: "BAR",
    name: "Trà chanh",
    description: "Trà xanh pha chanh tươi, mát lạnh.",
    basePrice: 25_000,
    sortOrder: 5,
    groupIds: ["seed-mg-size", "seed-mg-sweetness"],
  },
  {
    id: "seed-item-lime-soda",
    categoryId: "seed-cat-drink",
    stationCode: "BAR",
    name: "Soda chanh",
    description: "Soda chanh tươi với lá bạc hà.",
    basePrice: 35_000,
    sortOrder: 6,
    groupIds: ["seed-mg-size", "seed-mg-sweetness"],
  },
  {
    id: "seed-item-coke",
    categoryId: "seed-cat-drink",
    stationCode: "BAR",
    name: "Coca-Cola",
    description: null,
    basePrice: 25_000,
    sortOrder: 7,
    groupIds: ["seed-mg-size"],
  },
  {
    id: "seed-item-orange-juice",
    categoryId: "seed-cat-drink",
    stationCode: "BAR",
    name: "Nước cam ép",
    description: "Cam sành ép tươi mỗi ngày.",
    basePrice: 40_000,
    sortOrder: 8,
    groupIds: ["seed-mg-size"],
  },

  // ── Tráng miệng ──────────────────────────────────────────────────────────
  {
    id: "seed-item-bingsu",
    categoryId: "seed-cat-dessert",
    stationCode: "DESSERT",
    name: "Chè ba màu",
    description: "Đậu xanh, đậu đỏ, thạch lá dứa và nước cốt dừa trên đá bào.",
    basePrice: 35_000,
    sortOrder: 1,
    groupIds: ["seed-mg-sweetness"],
  },
  {
    id: "seed-item-mango-sticky-rice",
    categoryId: "seed-cat-dessert",
    stationCode: "DESSERT",
    name: "Chè khúc bạch",
    description: "Khúc bạch sữa hạnh nhân với nhãn và vải, nước đường thanh.",
    basePrice: 40_000,
    sortOrder: 2,
    groupIds: ["seed-mg-size"],
  },
  {
    id: "seed-item-coconut-ice-cream",
    categoryId: "seed-cat-dessert",
    stationCode: "DESSERT",
    name: "Kem dừa",
    description: "Kem dừa mát lạnh phục vụ trong trái dừa.",
    basePrice: 35_000,
    sortOrder: 3,
    groupIds: ["seed-mg-dessert-topping"],
  },
  {
    id: "seed-item-thai-tea-toast",
    categoryId: "seed-cat-dessert",
    stationCode: "DESSERT",
    name: "Bánh flan",
    description: "Bánh flan trứng sữa với lớp caramel và cà phê.",
    basePrice: 25_000,
    sortOrder: 4,
    groupIds: ["seed-mg-dessert-topping"],
  },
  {
    id: "seed-item-banana-roti",
    categoryId: "seed-cat-dessert",
    stationCode: "DESSERT",
    name: "Chuối nướng nước cốt dừa",
    description: "Chuối nếp nướng, rưới nước cốt dừa và đậu phộng rang.",
    basePrice: 35_000,
    sortOrder: 5,
    groupIds: ["seed-mg-dessert-topping"],
  },
];

/**
 * จุดขายของสาขา — โต๊ะนั่งกินและ "เคาน์เตอร์ซื้อกลับ"
 *
 * เคาน์เตอร์เป็นแถวใน SalePoint เหมือนโต๊ะ แต่ `kind = COUNTER` ซึ่ง
 * เปลี่ยนพฤติกรรมสามอย่าง: ไม่ขึ้นผังโต๊ะ · เปิดบิลใหม่ทุกครั้งไม่เข้าร่วมบิลเดิม ·
 * ไม่คิดเซอร์วิสชาร์จ (ดู lib/sale-point.ts)
 *
 * มี `tableCode` เหมือนกันเพราะคอลัมน์บังคับ แต่ **สแกนเข้าหน้าลูกค้าไม่ได้** —
 * resolveCustomerContext() ปฏิเสธจุดขายที่ไม่ใช่โต๊ะนั่ง (ไม่งั้นลูกค้าที่ถ่ายรูป
 * QR ของเคาน์เตอร์ไปจะเปิดบิลซื้อกลับเองได้จากที่บ้าน)
 */
const TABLES = [
  { id: "seed-table-a1", name: "A1", tableCode: "a1x7qk", seats: 2, sortOrder: 1, kind: "DINE_IN" as const },
  { id: "seed-table-a2", name: "A2", tableCode: "a2m4vd", seats: 4, sortOrder: 2, kind: "DINE_IN" as const },
  { id: "seed-table-a3", name: "A3", tableCode: "a3p9hz", seats: 4, sortOrder: 3, kind: "DINE_IN" as const },
  { id: "seed-table-b1", name: "B1", tableCode: "b1t6nw", seats: 6, sortOrder: 4, kind: "DINE_IN" as const },
  { id: "seed-table-b2", name: "B2", tableCode: "b2r3cy", seats: 6, sortOrder: 5, kind: "DINE_IN" as const },
  {
    id: "seed-counter-1",
    name: "Quầy mang đi",
    tableCode: "counter1",
    seats: 0,
    sortOrder: 90,
    kind: "COUNTER" as const,
  },
];

/** PIN คงเดิมทุกคน (001=1234 …) — smoke ทุกชุดและ dev:staff-cookie อ้างถึงค่าพวกนี้ */
const STAFF = [
  { id: "seed-staff-owner", code: "001", name: "Nguyễn Văn An", role: "OWNER" as const, pin: "1234" },
  { id: "seed-staff-cashier", code: "002", name: "Trần Thị Bình", role: "CASHIER" as const, pin: "2345" },
  { id: "seed-staff-server", code: "003", name: "Lê Văn Cường", role: "SERVER" as const, pin: "3456" },
  { id: "seed-staff-kitchen", code: "004", name: "Phạm Thị Dung", role: "KITCHEN" as const, pin: "4567" },
];

/**
 * ข้อมูลผู้ขายที่ต้องขึ้นบนใบเสร็จ (บทที่ 12)
 *
 * เป็นข้อมูลสมมติสำหรับ dev — ก่อนใช้งานจริงต้องแก้เป็นของร้านจริง
 * และ **ต้องให้ผู้สอบบัญชี/เจ้าหน้าที่ภาษีตรวจรูปแบบใบก่อน** เนื้อหาภาษีในโปรเจกต์นี้
 * ไม่ใช่คำแนะนำทางกฎหมาย
 *
 * MST เวียดนาม 10 หลัก — ไม่ขึ้นบนใบของสาขา VND อยู่แล้ว (receipt-issue.ts ตัด
 * เลขผู้เสียภาษีทิ้งสำหรับเอกสารที่ไม่ใช่ใบกำกับภาษีอย่างย่อของไทย)
 *
 * หมายเหตุ: Receipt snapshot ค่าพวกนี้ไว้ในแถวของตัวเองตอนออกใบ
 * แก้ที่นี่แล้วใบที่ออกไปก่อนหน้าไม่เปลี่ยนตาม ซึ่งเป็นพฤติกรรมที่ต้องการ
 */
const SELLER = {
  tenantName: "LAORUM Restaurant",
  branchName: "Chi nhánh trung tâm",
  /** ชื่อร้านตอนจอเป็น EN (`Branch.translations` · 2026-11-10) */
  branchNameEn: "Central branch",
  taxId: "0312345678",
  addressLine: "Setthathirath Road, Chanthabouly, Vientiane Capital, Laos",
  phone: "+856 21 222 123",
  receiptFooter: "Cảm ơn quý khách — hẹn gặp lại!",
};

/** รหัสเชนที่พิมพ์ตอนตั้งเครื่อง — scripts/_shared/seed-branch.ts อ้างถึงค่านี้ */
const TENANT_SLUG = "sen-vang";

/**
 * สาขาที่สองของเชน (ก้อนเชน 2026-09-14)
 *
 * มีไว้ให้ทุกเส้นทางที่ "ต้องแยกสาขา" ถูกทดสอบจริง — ก่อนก้อนนี้เคส `otherBranch`
 * ใน smoke สามชุดข้ามไปเงียบ ๆ ตลอด เพราะฐาน dev มีสาขาเดียว
 *
 * ใช้เมนูกลางของเชน · **ไม่มีสถานี DESSERT โดยตั้งใจ** — ของหวานจึงขายไม่ได้ที่ Q7 (โชว์กฎ no_station ของ menu-resolve.ts)
 * ชื่อโต๊ะ C1-C3 ไม่ชนกับ A1-B2 ของ HQ และรหัสพนักงาน 1xx ไม่ชนกับ 00x (ไม่ซ้ำทั้งเชน)
 */
const SECOND_BRANCH = {
  code: "Q7",
  name: "Chi nhánh Quận 7",
  nameEn: "District 7 branch",
  addressLine: "45 Nguyễn Thị Thập, Quận 7, TP. Hồ Chí Minh",
  phone: "028 3777 5678",
  stations: [
    { id: "seed-q7-station-hot", code: "HOT", name: "Bếp nóng", sortOrder: 1 },
    { id: "seed-q7-station-bar", code: "BAR", name: "Quầy pha chế", sortOrder: 2 },
  ],
  tables: [
    { id: "seed-q7-table-c1", name: "C1", tableCode: "q7c1hx", seats: 4, sortOrder: 1, kind: "DINE_IN" as const },
    { id: "seed-q7-table-c2", name: "C2", tableCode: "q7c2jv", seats: 4, sortOrder: 2, kind: "DINE_IN" as const },
    { id: "seed-q7-table-c3", name: "C3", tableCode: "q7c3kw", seats: 6, sortOrder: 3, kind: "DINE_IN" as const },
  ],
  staff: [
    { id: "seed-q7-manager", code: "101", name: "Võ Thị Hạnh", role: "MANAGER" as const, pin: "5678" },
    { id: "seed-q7-cashier", code: "102", name: "Đặng Văn Khoa", role: "CASHIER" as const, pin: "6789" },
  ],
};

async function main() {
  const tenant = await prisma.tenant.upsert({
    where: { id: "seed-tenant" },
    update: { taxId: SELLER.taxId, slug: TENANT_SLUG },
    create: {
      id: "seed-tenant",
      slug: TENANT_SLUG,
      // ราคาเมนูเชนเป็นกีบ (ร้านแรก HQ เป็น LAK · สาขา Q7 ที่เป็น VND จึงยังไม่มีราคา) — ไม่อยู่ใน update: ห้ามเปลี่ยนสกุลของราคาที่มีอยู่แล้ว
      menuCurrency: "LAK",
      name: SELLER.tenantName,
      taxId: SELLER.taxId,
    },
  });

  const branch = await prisma.branch.upsert({
    where: { tenantId_code: { tenantId: tenant.id, code: "HQ" } },
    /**
     * ⚠ `update` ไม่แตะสกุลเงิน/timezone/อัตราโดยตั้งใจ — สาขาที่เคยรับเงินแล้ว
     * สลับสกุลไม่ได้ (ยอดทุกคอลัมน์เป็นหน่วยย่อยของสกุลเดิม) ฐานเก่าที่ยังเป็นบาท
     * ต้อง `npm run db:reset` แล้ว seed ใหม่ ไม่ใช่ให้ seed ไปเขียนทับ (ดูคำเตือนท้าย main)
     */
    // ชื่ออังกฤษเขียนทับทุกครั้งเหมือนคำแปลเมนู (แก้ในหลังร้านแล้วสั่ง seed ซ้ำ = กลับเป็นค่านี้)
    update: {
      addressLine: SELLER.addressLine,
      phone: SELLER.phone,
      translations: { en: { name: SELLER.branchNameEn }, lo: { name: LAO_BRANCH_NAMES.HQ } },
    },
    create: {
      tenantId: tenant.id,
      code: "HQ",
      name: SELLER.branchName,
      translations: { en: { name: SELLER.branchNameEn }, lo: { name: LAO_BRANCH_NAMES.HQ } },
      addressLine: SELLER.addressLine,
      phone: SELLER.phone,
      receiptFooter: SELLER.receiptFooter,
      // 500 basis point = phí phục vụ 5% — จำนวนเต็มเสมอ ห้าม float
      // **จงใจไม่ใช่ 0** — 0 จะลบความต่างระหว่างนั่งกินกับซื้อกลับที่ chargesServiceCharge()
      // มีไว้เพื่อสิ่งนี้ แล้วเทสต์ที่ตรึงเรื่องนั้นจะกลายเป็นเทสต์เปล่า
      serviceChargeBp: 500,
      // VAT 8% — อัตราลดของเวียดนามที่ครอบอาหาร/เครื่องดื่ม (อัตรามาตรฐานคือ 10%)
      vatRateBp: 800,
      /**
       * เมนูนั่งทานของเวียดนามส่วนใหญ่เขียน "giá chưa bao gồm VAT và phí phục vụ"
       * = ราคายังไม่รวม VAT → calculateBill() เดินเส้นทาง "บวกเพิ่ม" ซึ่งเป็นคนละสูตร
       * กับเส้นทาง "ถอดออก" ที่สาขาไทยเดิมใช้ · อยากได้ราคารวมทุกอย่างในตัวเลขเดียว
       * ให้พลิกค่านี้เป็น true ฟิลด์เดียว สูตรรองรับทั้งสองทางอยู่แล้ว
       */
      pricesIncludeVat: false,
      /**
       * ⚠ LAK ไม่มีหน่วยย่อย — 45000 คือ ₭45,000 ราคาทุกตัวข้างบนเป็นกีบเต็มจำนวน
       * เขียนไว้ตรง ๆ เพราะสกุลเงินเป็นสิ่งที่ "ต้องตั้งใจเลือก" ไม่ใช่ค่าที่ปล่อยผ่าน
       */
      currency: "LAK",
      /**
       * ⚠ ตัวนี้ลืมง่ายที่สุดในไฟล์ — timezone คุม branchDayKey() ซึ่งใช้ทั้งกับ
       * เลขบิลรายวัน (orderNumber) และ unique key ของเลขคิว [branchId, queueDay, queueNumber]
       * ทิ้งไว้เป็นเวลาไทยแล้ววันจะตัดผิดชั่วโมง (เวียดนามกับไทยเวลาเดียวกันก็จริง
       * แต่ชื่อโซนต้องถูก — รายงานและเอกสารแสดงชื่อโซนนี้)
       */
      timezone: "Asia/Vientiane",
    },
  });

  for (const station of STATIONS) {
    await prisma.station.upsert({
      where: { id: station.id },
      update: { name: station.name, sortOrder: station.sortOrder },
      create: { ...station, branchId: branch.id },
    });
  }

  for (const category of CATEGORIES) {
    await prisma.menuCategory.upsert({
      where: { id: category.id },
      update: { name: category.name, sortOrder: category.sortOrder, branchId: null, translations: menuEnLo(category.id) },
      // เมนูทั้งหมดเป็นของเชน (branchId: null) — ทุกร้านในเชนใช้ร่วมกัน (spec เมนูกลางของเชน)
      create: { ...category, tenantId: tenant.id, branchId: null, translations: menuEnLo(category.id) },
    });
  }

  for (const group of MODIFIER_GROUPS) {
    const { modifiers, ...groupData } = group;

    await prisma.modifierGroup.upsert({
      where: { id: groupData.id },
      update: { ...groupData, branchId: null, translations: menuEnLo(groupData.id) },
      create: { ...groupData, tenantId: tenant.id, branchId: null, translations: menuEnLo(groupData.id) },
    });

    for (const [index, modifier] of modifiers.entries()) {
      await prisma.modifier.upsert({
        where: { id: modifier.id },
        update: {
          name: modifier.name,
          priceDelta: modifier.priceDelta,
          // ตัวเลือกย้ายกลุ่มได้ (Không thịt → Bỏ bớt · 2026-12-21)
          modifierGroupId: groupData.id,
          sortOrder: index,
          branchId: null,
          translations: menuEnLo(modifier.id),
        },
        create: {
          ...modifier,
          sortOrder: index,
          tenantId: tenant.id,
          branchId: null,
          modifierGroupId: groupData.id,
          translations: menuEnLo(modifier.id),
        },
      });
    }
  }

  for (const item of MENU_ITEMS) {
    const { groupIds, ...itemData } = item;

    await prisma.menuItem.upsert({
      where: { id: itemData.id },
      update: {
        name: itemData.name,
        description: itemData.description,
        basePrice: itemData.basePrice,
        sortOrder: itemData.sortOrder,
        categoryId: itemData.categoryId,
        stationCode: itemData.stationCode,
        branchId: null,
        translations: menuItemTranslations(itemData.id),
      },
      create: { ...itemData, tenantId: tenant.id, branchId: null, translations: menuItemTranslations(itemData.id) },
    });

    for (const [index, modifierGroupId] of groupIds.entries()) {
      await prisma.menuItemModifierGroup.upsert({
        where: {
          menuItemId_modifierGroupId: { menuItemId: itemData.id, modifierGroupId },
        },
        update: { sortOrder: index },
        create: { menuItemId: itemData.id, modifierGroupId, sortOrder: index },
      });
    }
  }

  // หมวดอาหารลาว ราคาเป็นกีบ — ฐานเก่าที่เมนูเชนยังเป็นสกุลอื่นข้ามไป (ราคาจะผิดความหมาย)
  if (tenant.menuCurrency === "LAK") {
    await writeLaoMenu(prisma, tenant.id);
  }

  for (const table of TABLES) {
    await prisma.salePoint.upsert({
      where: { id: table.id },
      update: {
        name: table.name,
        seats: table.seats,
        sortOrder: table.sortOrder,
        kind: table.kind,
      },
      create: { ...table, branchId: branch.id },
    });
  }

  for (const member of STAFF) {
    const { pin, ...staffData } = member;

    await prisma.staff.upsert({
      where: { id: staffData.id },
      // ไม่แตะ pinHash ตอน update เพื่อไม่ให้สั่ง seed ซ้ำแล้ว PIN เปลี่ยนทุกรอบ
      update: { name: staffData.name, role: staffData.role },
      create: { ...staffData, tenantId: tenant.id, branchId: branch.id, pinHash: hashPin(pin) },
    });
  }

  /**
   * ตัวเดินเลขเอกสารต้องมีอยู่ก่อนการรับเงินครั้งแรกเสมอ
   *
   * ไม่ปล่อยให้ issueReceipt() upsert เอาเองตอนใช้งาน เพราะการ upsert ครั้งแรก
   * ของสาขาใหม่จะแข่งกันเองถ้าสองเครื่องรับเงินพร้อมกันในนาทีนั้น แล้วเครื่องหนึ่ง
   * จะชน unique violation ทั้งที่ลูกค้าจ่ายเงินไปแล้ว — ราคาถูกกว่ามากที่จะให้แถวนี้
   * เกิดพร้อมสาขา (migration ทำให้สาขาเดิม · seed ทำให้สาขาที่สร้างจาก seed)
   */
  for (const series of DOCUMENT_SERIES) {
    await prisma.documentCounter.upsert({
      where: { branchId_series: { branchId: branch.id, series } },
      // ห้ามแตะ lastSeq ตอน update เด็ดขาด — สั่ง seed ซ้ำแล้วเลขต้องไม่ถอยกลับ
      update: {},
      create: { branchId: branch.id, series },
    });
  }

  // ── สาขาที่สอง ────────────────────────────────────────────────────────────
  const second = await prisma.branch.upsert({
    where: { tenantId_code: { tenantId: tenant.id, code: SECOND_BRANCH.code } },
    // เหตุผลเดียวกับ HQ: update ไม่แตะสกุลเงิน/timezone/อัตรา
    update: {
      addressLine: SECOND_BRANCH.addressLine,
      phone: SECOND_BRANCH.phone,
      translations: { en: { name: SECOND_BRANCH.nameEn }, lo: { name: LAO_BRANCH_NAMES.Q7 } },
    },
    create: {
      tenantId: tenant.id,
      code: SECOND_BRANCH.code,
      name: SECOND_BRANCH.name,
      translations: { en: { name: SECOND_BRANCH.nameEn }, lo: { name: LAO_BRANCH_NAMES.Q7 } },
      addressLine: SECOND_BRANCH.addressLine,
      phone: SECOND_BRANCH.phone,
      receiptFooter: SELLER.receiptFooter,
      serviceChargeBp: 500,
      vatRateBp: 800,
      pricesIncludeVat: false,
      currency: "VND",
      timezone: "Asia/Ho_Chi_Minh",
    },
  });

  for (const station of SECOND_BRANCH.stations) {
    await prisma.station.upsert({
      where: { id: station.id },
      update: { name: station.name, sortOrder: station.sortOrder },
      create: { ...station, branchId: second.id },
    });
  }

  for (const table of SECOND_BRANCH.tables) {
    await prisma.salePoint.upsert({
      where: { id: table.id },
      update: { name: table.name, seats: table.seats, sortOrder: table.sortOrder, kind: table.kind },
      create: { ...table, branchId: second.id },
    });
  }

  for (const member of SECOND_BRANCH.staff) {
    const { pin, ...staffData } = member;

    await prisma.staff.upsert({
      where: { id: staffData.id },
      update: { name: staffData.name, role: staffData.role },
      create: { ...staffData, tenantId: tenant.id, branchId: second.id, pinHash: hashPin(pin) },
    });
  }

  for (const series of DOCUMENT_SERIES) {
    await prisma.documentCounter.upsert({
      where: { branchId_series: { branchId: second.id, series } },
      update: {},
      create: { branchId: second.id, series },
    });
  }

  console.log(
    [
      `seeded tenant=${tenant.name} branch=${branch.code} (${branch.id}) ${branch.currency} ${branch.timezone}`,
      `  stations=${STATIONS.length} categories=${CATEGORIES.length} items=${MENU_ITEMS.length}`,
      `  modifierGroups=${MODIFIER_GROUPS.length} tables=${TABLES.length} staff=${STAFF.length}`,
      `  ลองเปิดหน้าลูกค้าที่ /t/${TABLES[0].tableCode}`,
      `  PIN พนักงาน dev: ${STAFF.map((s) => `${s.code}=${s.pin}`).join(" ")}`,
      `  เชน ${TENANT_SLUG} · สาขาที่สอง ${second.code} (${second.id}) tables=${SECOND_BRANCH.tables.length} ` +
        `staff=${SECOND_BRANCH.staff.map((s) => `${s.code}=${s.pin}`).join(" ")} · ใช้เมนูกลางของเชน (ไม่มีของหวาน — ไม่มีสถานี DESSERT)`,
    ].join("\n"),
  );

  // ฐานเก่าที่สร้างก่อนเปลี่ยนเป็นกีบ — upsert ไม่เขียนทับสกุลเงิน (ดูเหตุผลข้างบน)
  // ราคาเมนูใหม่เป็นกีบเต็มจำนวน ถ้าสาขายังเป็นบาท 65000 จะกลายเป็น ฿650.00
  if (branch.currency !== "LAK") {
    console.warn(
      `\n⚠ สาขานี้ยังเป็น ${branch.currency} แต่ราคาใน seed เป็นกีบ — สั่ง npm run db:reset ` +
        "แล้ว npx prisma migrate dev และ npm run db:seed ใหม่",
    );
  }
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
