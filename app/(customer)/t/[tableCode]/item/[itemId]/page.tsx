import { notFound, redirect } from "next/navigation";

import { PriceTag } from "@/components/price-tag";
import { getLocale } from "@/lib/server/locale";
import { getCustomerMenu, getCustomerMenuItem } from "@/lib/server/menu";
import { resolveCustomerContext } from "@/lib/server/service-session";

import { ItemOptionsForm, type OptionGroupView } from "@/components/item-options-form";
import { addToCartAction } from "../../actions";
import { CustomerHeader } from "../../_components/customer-header";
import { DishSwiper } from "../../_components/dish-swiper";
import { DishTranslate } from "../../_components/dish-translate";
import { PageSlide } from "../../_components/page-slide";

/**
 * หน้ารายละเอียดเมนู + เลือกตัวเลือก (บทที่ 6-7)
 *
 * แยกเป็นคนละ route กับหน้ารวมเมนู ไม่ทำเป็น modal ฝั่ง client เพราะ
 *   - ปุ่มย้อนกลับของมือถือทำงานตามที่ลูกค้าคาดหวัง
 *   - หน้ารวมเมนูไม่ต้องแบก JS ของฟอร์มตัวเลือกทุกเมนูติดไปตั้งแต่แรก
 *
 * โครงข้อมูลตัวเลือกมาจาก DB ล้วน (MenuItem → ModifierGroup → Modifier)
 * ไม่มีการ hardcode ว่าเมนูไหนมีขนาด/ความหวาน (CLAUDE.md หัวข้อ 4)
 */
export default async function MenuItemPage({
  params,
}: {
  params: Promise<{ tableCode: string; itemId: string }>;
}) {
  const { tableCode, itemId } = await params;
  const context = await resolveCustomerContext(tableCode);

  if (!context) {
    notFound();
  }

  // สกุลเงินมาจากสาขาเสมอ ห้าม hardcode บาท — สาขาลาว/เวียดนามใช้คนละสกุล
  const currency = context.branch.currency;

  // ยังไม่ได้เปิดโต๊ะ (หรือรอบหมดอายุ) — กลับไปเริ่มที่หน้าแรกของโต๊ะก่อน
  if (!context.session) {
    redirect(`/t/${tableCode}`);
  }

  const locale = await getLocale();
  const [item, menu] = await Promise.all([
    getCustomerMenuItem(context.branch, itemId, locale),
    getCustomerMenu(context.branch, locale),
  ]);

  if (!item) {
    notFound();
  }

  // จานในหมวดเดียวกันที่ขายได้ตอนนี้ (ตัวกรองเดียวกับหน้าเมนู) — ให้ปัดซ้าย/ขวาไปจานข้าง ๆ
  const siblings = menu.find((category) => category.id === item.category.id)?.items ?? [];
  const swipeDishes = siblings.some((dish) => dish.id === item.id)
    ? siblings.map((dish) => ({ id: dish.id, name: dish.name, imageUrl: dish.imageUrl, cutout: dish.imageCutout }))
    : [{ id: item.id, name: item.name, imageUrl: item.imageUrl, cutout: item.imageCutout }];

  const groups: OptionGroupView[] = item.modifierGroups.map((link) => ({
    id: link.modifierGroup.id,
    name: link.modifierGroup.name,
    required: link.modifierGroup.required,
    minSelect: link.modifierGroup.minSelect,
    maxSelect: link.modifierGroup.maxSelect,
    modifiers: link.modifierGroup.modifiers.map((modifier) => ({
      id: modifier.id,
      name: modifier.name,
      priceDelta: modifier.priceDelta,
      imageUrl: modifier.imageUrl,
    })),
  }));

  return (
    <>
      <CustomerHeader
        tableName={context.table.name}
        branch={context.branch}
        currency={currency}
        backHref={`/t/${tableCode}?cat=${item.category.id}`}
        overlay={Boolean(item.imageUrl) || swipeDishes.length > 1}
      />

      <PageSlide>
      <main className="flex flex-1 flex-col gap-5 px-4 pt-4">
        {/* หัวแบบ "จานกลม" (2026-12-21 · ตามคลิปตัวอย่างของผู้ใช้): รูปเดิมตัดวงกลมเหมือนจานมองจากบน
            วางบนรูปเดียวกันที่เบลอ+จาง แล้วไล่สีลงพื้นหน้า — ใช้รูปที่มีอยู่ ไม่ต้องมีรูปไดคัท */}
        {item.imageUrl || swipeDishes.length > 1 ? (
          // รูปติดอยู่กับที่ (sticky ใต้หัวจอ) — แผ่นตัวเลือกข้างล่างเลื่อนขึ้นมาทับ · จานหดตามการเลื่อน (`.dish-plate` ใน globals.css)
          // ปัดซ้าย/ขวาที่จาน = จานถัดไปในหมวด (`DishSwiper`)
          <div className="sticky top-0 -mx-4 -mt-4 h-[380px] flex-none overflow-hidden">
            <DishSwiper key={item.id} dishes={swipeDishes} currentId={item.id} tableCode={tableCode} />
          </div>
        ) : null}

        {/* แผ่นตัวเลือก: มุมบนมน + เงาขึ้นด้านบน เลื่อนทับรูป (แบบหน้า "ingredients" ในคลิป) */}
        <div
          className={`relative z-[1] -mx-4 flex flex-1 flex-col gap-5 bg-neutral-50 px-4 pt-6 ${
            item.imageUrl || swipeDishes.length > 1 ? "-mt-10 rounded-t-[28px] shadow-[0_-12px_28px_-16px_rgba(0,0,0,0.35)]" : ""
          }`}
        >
        <div className="flex flex-col items-center gap-1 text-center">
          <p className="text-xs font-medium tracking-wide text-neutral-500 uppercase">{item.category.name}</p>
          <h1 className="text-[26px] leading-tight font-bold">{item.name}</h1>
          {item.description ? (
            <p className="max-w-[34ch] text-sm text-neutral-600">{item.description}</p>
          ) : null}
          <div className="pt-1 text-xl font-bold">
            <PriceTag
              price={item.basePrice}
              listPrice={item.listPrice}
              promotionName={item.promotionName}
              currency={currency}
              align="center"
            />
          </div>
          {/* แปลเฉพาะจานนี้ (ไทย/ลาว/จีน/เกาหลี) — ไม่มีคำแปลที่บันทึกไว้ = ไม่มีปุ่ม · ปุ่มเล็ก (รีวิวมือถือ: เดิมกินที่ใต้ชื่อ) */}
          {item.dishTranslations.length > 0 ? (
            <div className="pt-1">
              <DishTranslate translations={item.dishTranslations} />
            </div>
          ) : null}
        </div>

        <ItemOptionsForm
          action={addToCartAction}
          hiddenFields={{ tableCode, menuItemId: item.id }}
          basePrice={item.basePrice}
          groups={groups}
          currency={currency}
        />
        </div>
      </main>
      </PageSlide>
    </>
  );
}
