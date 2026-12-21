import { notFound, redirect } from "next/navigation";

import { ItemOptionsForm, type OptionGroupView } from "@/components/item-options-form";
import { canAccessScreen } from "@/lib/rbac";
import { salePointDisplayName } from "@/lib/sale-point";
import { getT } from "@/lib/server/locale";
import { getCustomerMenuItem } from "@/lib/server/menu";
import { getPosSession } from "@/lib/server/pos";
import { getCurrentStaff } from "@/lib/server/staff-session";

import { ItemOptionsSheet } from "../../../../_components/item-options-sheet";
import { posAddToCartAction } from "../../../../actions";

/**
 * เลือกตัวเลือกของเมนูสำหรับบิลซื้อกลับ
 *
 * แฝดของ `/pos/table/[tableId]/menu/[itemId]` — ต่างกันแค่ **หาบิลจาก sessionId
 * ไม่ใช่จาก tableId** และแนบ `sessionId` เข้าไปในฟอร์มเพื่อให้ action รู้ว่าใบไหน
 *
 * กฎ required/minSelect/maxSelect และการคิดราคาอยู่ใน `<ItemOptionsForm>`
 * ตัวเดียวกับหน้าลูกค้าและหน้าโต๊ะ — ไม่มีสำเนาที่สอง
 */
export default async function PosCounterMenuItemPage({
  params,
}: {
  params: Promise<{ sessionId: string; itemId: string }>;
}) {
  const { t, locale } = await getT();
  const staff = await getCurrentStaff("pos");

  if (!staff || !canAccessScreen(staff.role, "pos")) {
    redirect("/pos/login");
  }

  const { sessionId, itemId } = await params;
  const currency = staff.branch.currency;
  const detail = await getPosSession(staff.branchId, sessionId);

  if (!detail?.session) {
    notFound();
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
      crumb={`${salePointDisplayName(detail.table, detail.session, t)} · ${item.category.name}`}
      item={item}
      currency={currency}
      closeHref={`/pos/counter/${sessionId}?cat=${item.category.id}`}
      closeLabel={t("pos.item.close")}
    >
      <ItemOptionsForm
        action={posAddToCartAction}
        /**
         * `sessionId` คือสิ่งที่บอก action ว่าเป็นบิลใบไหน — ขาดไปเมื่อไหร่
         * action จะปฏิเสธ (เคาน์เตอร์มีหลายบิลเปิดพร้อมกัน จึงไม่ยอมเดา)
         */
        hiddenFields={{
          tableId: detail.table.id,
          sessionId: detail.session.id,
          menuItemId: item.id,
        }}
        basePrice={item.basePrice}
        groups={groups}
        currency={currency}
        skin="pos"
      />
    </ItemOptionsSheet>
  );
}
