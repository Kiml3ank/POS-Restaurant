import { notFound, redirect } from "next/navigation";

import { ItemOptionsForm, type OptionGroupView } from "@/components/item-options-form";
import { canAccessScreen } from "@/lib/rbac";
import { getT } from "@/lib/server/locale";
import { getCustomerMenuItem } from "@/lib/server/menu";
import { getPosTable } from "@/lib/server/pos";
import { getCurrentStaff } from "@/lib/server/staff-session";

import { ItemOptionsSheet } from "../../../../_components/item-options-sheet";
import { posAddToCartAction } from "../../../../actions";

/**
 * เลือกตัวเลือกของเมนูจากเครื่อง POS (บทที่ 9)
 *
 * ใช้ <ItemOptionsForm> ตัวเดียวกับหน้าลูกค้า ต่างกันแค่ action ที่ส่งเข้าไป —
 * ฝั่งลูกค้าตรวจสิทธิ์ด้วย cookie ของรอบโต๊ะ ฝั่งนี้ตรวจด้วย session พนักงาน
 * กฎ required/minSelect/maxSelect และการคิดราคาจึงเหมือนกันเป๊ะทั้งสองทาง
 * โดยไม่ต้องเขียนซ้ำ (ส่ง skin="pos" เพื่อเปลี่ยนแค่หน้าตา ไม่แตะกฎ)
 *
 * design วางขั้นนี้เป็น modal ทับจอสั่งของ ที่นี่เป็นคนละ route จึงทำเป็น
 * แผ่นกลางจอหน้าตาเหมือน modal แทน — ตั้งใจไม่ทำ modal จริงเพราะการเลือก
 * ตัวเลือกต้องมี URL ของตัวเอง (พนักงานกดปุ่ม back ของเบราว์เซอร์เป็นประจำ)
 */
export default async function PosMenuItemPage({
  params,
}: {
  params: Promise<{ tableId: string; itemId: string }>;
}) {
  const { t, locale } = await getT();
  const staff = await getCurrentStaff("pos");

  if (!staff || !canAccessScreen(staff.role, "pos")) {
    redirect("/pos/login");
  }

  const { tableId, itemId } = await params;
  const currency = staff.branch.currency;
  const detail = await getPosTable(staff.branchId, tableId);

  if (!detail) {
    notFound();
  }

  if (!detail.session) {
    redirect(`/pos/table/${tableId}`);
  }

  const item = await getCustomerMenuItem(staff.branch, itemId, locale);

  if (!item) {
    notFound();
  }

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
    <ItemOptionsSheet
      crumb={`${t("salePoint.tableNamed", { name: detail.table.name })} · ${item.category.name}`}
      item={item}
      currency={currency}
      closeHref={`/pos/table/${tableId}?cat=${item.category.id}`}
      closeLabel={t("pos.item.close")}
    >
      <ItemOptionsForm
        action={posAddToCartAction}
        hiddenFields={{ tableId, menuItemId: item.id }}
        basePrice={item.basePrice}
        groups={groups}
        currency={currency}
        skin="pos"
      />
    </ItemOptionsSheet>
  );
}
