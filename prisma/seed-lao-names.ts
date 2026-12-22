/**
 * ชื่อลาวของหมวด/กลุ่มตัวเลือก/ตัวเลือกของเมนูเวียดนาม และชื่อสาขา (2026-12-22)
 * · จานเวียดนามอยู่ที่ `seed-dish-translations.ts` · เมนูลาวอยู่ที่ `seed-lao-menu.ts`
 * · ใช้ทั้งใน seed และ `scripts/import-lao-names.ts` · คำยังไม่ผ่านการตรวจโดยเจ้าของภาษา
 */
export const LAO_CATEGORY_NAMES: Record<string, string> = {
  "seed-cat-rice": "ອາຫານຈານຫຼັກ",
  "seed-cat-soup": "ເຝີ ແລະ ເສັ້ນນ້ຳ",
  "seed-cat-appetizer": "ອາຫານເລີ່ມຕົ້ນ",
  "seed-cat-drink": "ເຄື່ອງດື່ມ",
  "seed-cat-dessert": "ຂອງຫວານ",
};

export const LAO_GROUP_NAMES: Record<string, string> = {
  "seed-mg-spice": "ລະດັບຄວາມເຜັດ",
  "seed-mg-size": "ຂະໜາດ",
  "seed-mg-sweetness": "ລະດັບຄວາມຫວານ",
  "seed-mg-topping": "ເພີ່ມເຄື່ອງ",
  "seed-mg-remove": "ບໍ່ໃສ່",
  "seed-mg-dessert-topping": "ເຄື່ອງໂຮຍໜ້າຂອງຫວານ",
};

export const LAO_MODIFIER_NAMES: Record<string, string> = {
  "seed-mod-spice-none": "ບໍ່ເຜັດ",
  "seed-mod-spice-mild": "ເຜັດໜ້ອຍ",
  "seed-mod-spice-medium": "ເຜັດກາງ",
  "seed-mod-spice-hot": "ເຜັດຫຼາຍ",
  "seed-mod-size-regular": "ທຳມະດາ",
  "seed-mod-size-large": "ໃຫຍ່",
  "seed-mod-sweet-0": "ບໍ່ໃສ່ນ້ຳຕານ",
  "seed-mod-sweet-50": "ຫວານໜ້ອຍ",
  "seed-mod-sweet-100": "ຫວານປົກກະຕິ",
  "seed-mod-sweet-150": "ຫວານຫຼາຍ",
  "seed-mod-top-egg": "ໄຂ່ດາວ",
  "seed-mod-top-rice": "ເພີ່ມເຂົ້າ",
  "seed-mod-top-nomeat": "ບໍ່ໃສ່ຊີ້ນ",
  "seed-mod-top-cheese": "ຊີສ",
  "seed-mod-top-chicken": "ເພີ່ມໄກ່",
  "seed-mod-top-shrimp": "ເພີ່ມກຸ້ງ",
  "seed-mod-dtop-whipped": "ວິບຄຣີມ",
  "seed-mod-dtop-chocolate": "ຊອດຊັອກໂກແລັດ",
  "seed-mod-dtop-condensed": "ນົມຂຸ້ນ",
  "seed-mod-dtop-banana": "ກ້ວຍ",
  "seed-mod-dtop-icecream": "ກະແລັມໜຶ່ງກ້ອນ",
};

/** ผูกด้วย `Branch.code` (id ของสาขาสุ่ม) */
export const LAO_BRANCH_NAMES: Record<string, string> = {
  HQ: "ສາຂາກາງ",
  Q7: "ສາຂາເຂດ 7",
};
