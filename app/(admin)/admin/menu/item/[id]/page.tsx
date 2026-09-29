import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { formatMoney } from "@/lib/money";
import { canAccessScreen, canEditChainMenu, canEditMenu } from "@/lib/rbac";
import { getT } from "@/lib/server/locale";
import { getMenuItemForEdit } from "@/lib/server/menu-admin";
import { getCurrentStaff } from "@/lib/server/staff-session";

import {
  ChainStopButton,
  DeleteButton,
  MenuItemBranchForm,
  MenuItemForm,
  MenuItemGroupsForm,
} from "../../../_components/menu-forms";

/**
 * ฟอร์มเมนูหนึ่งรายการ — route เดียวทั้งสร้างใหม่และแก้ของเดิม (`[id] === "new"`)
 *
 * แบ่งเป็นกล่องที่บันทึกแยกกันโดยตั้งใจ:
 *   1. ข้อมูลเมนู (ชื่อ/ราคา/หมวด/สถานี/รูป) — ของเชนแก้ได้เฉพาะเจ้าของเชน คนอื่นเห็นอ่านอย่างเดียว
 *   2. "ที่ร้านนี้" (เฉพาะเมนูเชน) — ขายไหม · ราคาของร้าน · ผู้จัดการร้านตั้งได้
 *   3. กลุ่มตัวเลือกที่ผูกอยู่ — ต้องมีเมนูใน DB ก่อนถึงจะผูกได้ จึงโผล่เฉพาะตอนแก้
 *   4. หยุดขายทั้งเชน (เจ้าของเชน) · ลบถาวร — แยกออกมาให้ห่างจากปุ่มบันทึก เพราะกดพลาดแล้วกระทบกว้าง
 */
export default async function AdminMenuItemPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ owner?: string }>;
}) {
  const { t } = await getT();
  const staff = await getCurrentStaff("admin");

  if (!staff || !canAccessScreen(staff.role, "admin")) {
    redirect("/admin/login");
  }

  if (!canEditMenu(staff.role)) {
    redirect("/admin/menu");
  }

  const { id } = await params;
  const isNew = id === "new";
  const data = await getMenuItemForEdit(staff.branch, isNew ? null : id);

  if (!data) {
    notFound();
  }

  const { item, resolved, categories, stations, groups, menuCurrency } = data;
  const editChain = canEditChainMenu(staff.role);
  // เมนูใหม่ของเชนสร้างได้เฉพาะเจ้าของเชน — ผู้จัดการที่พิมพ์ ?owner=chain เองได้เมนูของร้าน
  const owner = data.owner ?? ((await searchParams).owner === "chain" && editChain ? "chain" : "branch");
  const canEditItem = owner === "branch" || editChain;
  // ราคาในฟอร์มอยู่ในสกุลของเจ้าของแถว (เมนูเชน = สกุลเชน ไม่ใช่สกุลของร้านที่ยืนอยู่)
  const formCurrency = owner === "chain" ? menuCurrency : staff.branch.currency;
  // เมนูเชนอยู่ได้เฉพาะในหมวดเชน · เมนูร้านเลือกได้ทั้งหมวดเชนและหมวดของร้าน
  const formCategories = categories.filter((category) => owner === "branch" || category.owner === "chain");
  const formGroups = groups.filter((group) => owner === "branch" || group.owner === "chain");

  if (formCategories.length === 0) {
    redirect(`/admin/menu/category/new?owner=${owner}`);
  }

  return (
    <main className="min-h-0 flex-1 overflow-auto p-4 lg:p-6">
      <div className="mx-auto flex w-full max-w-[560px] flex-col gap-5">
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-baseline gap-3">
            <span className="display text-[22px]">
              {t(isNew ? "admin.item.addTitle" : "admin.item.editTitle")}
            </span>
            <span className={`tag ${owner === "chain" ? "tag-neutral" : "tag-accent"}`}>
              {t(owner === "chain" ? "admin.menu.ownerChain" : "admin.menu.ownerBranch")}
            </span>
          </span>
          <Link href="/admin/menu" className="btn btn-ghost h-10 text-[14px]">
            {t("common.cancel")}
          </Link>
        </div>

        {canEditItem ? (
          <div className="panel p-4 sm:p-5">
            <MenuItemForm
              item={
                item
                  ? {
                      id: item.id,
                      name: item.name,
                      description: item.description,
                      categoryId: item.categoryId,
                      stationCode: item.stationCode,
                      imageUrl: item.imageUrl,
                      basePrice: item.basePrice,
                      translations: item.translations,
                    }
                  : null
              }
              categories={formCategories}
              stations={stations}
              currency={formCurrency}
              owner={owner}
            />
          </div>
        ) : item ? (
          <div className="panel flex flex-col gap-2 p-4 sm:p-5">
            <span className="display text-[19px]">{item.name}</span>
            <span className="kicker">
              {t("admin.item.chainPrice")} · {formatMoney(item.basePrice, menuCurrency)}
              {item.stationCode ? ` · ${item.stationCode}` : ""}
            </span>
            <p className="kicker">{t("admin.item.chainReadOnly")}</p>
          </div>
        ) : null}

        {item && resolved && owner === "chain" ? (
          <div className="panel flex flex-col gap-3 p-4 sm:p-5">
            <span className="kicker">{t("admin.item.branchTitle")}</span>
            {/* สถานะที่ร้านนี้ตอนนี้ — บอกเหตุผลตรง ๆ ว่าทำไมลูกค้าไม่เห็นเมนูนี้ */}
            {resolved.reasons.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {resolved.reasons.map((reason) => (
                  <span key={reason} className="tag tag-accent">
                    {t(`menu.reason.${reason}`)}
                  </span>
                ))}
              </div>
            ) : null}
            <MenuItemBranchForm
              menuItemId={item.id}
              offered={resolved.setting?.offered ?? true}
              price={resolved.setting?.price ?? null}
              chainPrice={menuCurrency === staff.branch.currency ? item.basePrice : null}
              currency={staff.branch.currency}
            />
          </div>
        ) : null}

        {item && canEditItem ? (
          <div className="panel flex flex-col gap-3 p-4 sm:p-5">
            <span className="kicker">{t("admin.item.groupsTitle")}</span>
            <MenuItemGroupsForm
              menuItemId={item.id}
              groups={formGroups}
              selectedIds={item.modifierGroups.map((link) => link.modifierGroupId)}
            />
          </div>
        ) : null}

        {item && owner === "chain" && editChain ? (
          <div className="panel flex flex-col gap-3 p-4 sm:p-5">
            <span className="kicker">{t("admin.item.chainStopTitle")}</span>
            <ChainStopButton entity="menuItem" id={item.id} stopped={!item.isAvailable} />
          </div>
        ) : null}

        {item && canEditItem ? (
          <div className="panel flex flex-col gap-3 p-4 sm:p-5">
            <span className="kicker">{t("admin.item.deleteTitle")}</span>
            <p className="text-[14px] text-[var(--color-neutral-700)]">
              {t("admin.item.deleteHint", { soldOut: t("admin.toggle.off") })}
            </p>
            <DeleteButton entity="menuItem" id={item.id} name={item.name} />
          </div>
        ) : null}

        {isNew ? <p className="kicker">{t("admin.item.saveFirst")}</p> : null}
      </div>
    </main>
  );
}
