import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { canAccessScreen, canEditChainMenu, canEditMenu } from "@/lib/rbac";
import { prisma } from "@/lib/server/db";
import { getT } from "@/lib/server/locale";
import { getModifierGroup } from "@/lib/server/menu-admin";
import { getCurrentStaff } from "@/lib/server/staff-session";

import { DeleteButton, ModifierBranchPriceForm, ModifierGroupForm } from "../../_components/menu-forms";

/**
 * ฟอร์มกลุ่มตัวเลือก — route เดียวทั้งสร้างใหม่และแก้ของเดิม (`[id] === "new"`)
 *
 * ตัวเลือกย่อยแก้อยู่ในฟอร์มเดียวกับกลุ่ม ไม่แยกหน้า เพราะกฎการเลือก
 * (บังคับไหม · ขั้นต่ำ/สูงสุดกี่ชิ้น) ตรวจสอบกันเองกับ "จำนวนตัวเลือกที่มี" —
 * เช่น ขั้นต่ำ 2 แต่มีตัวเลือกเดียว = ลูกค้าจะกดใส่ตะกร้าไม่ผ่านตลอดกาล
 * ถ้าแยกสองหน้า คนกดจะบันทึกกฎก่อนแล้วเพิ่มตัวเลือกทีหลัง ซึ่งมีช่วงที่ผิดกฎอยู่จริง
 */
export default async function AdminModifierGroupPage({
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
    redirect("/admin/modifiers");
  }

  const { id } = await params;
  const isNew = id === "new";
  const group = isNew ? null : await getModifierGroup(staff.branch, id);

  if (!isNew && !group) {
    notFound();
  }

  const newOwner = (await searchParams).owner === "chain" && canEditChainMenu(staff.role) ? "chain" : "branch";
  const owner = group?.owner ?? newOwner;
  // กลุ่มของเชน: เจ้าของเชนแก้ได้ · คนอื่นเห็นอ่านอย่างเดียว + ตั้งราคาของร้านได้
  const canEditGroup = owner === "branch" || canEditChainMenu(staff.role);
  const tenant = await prisma.tenant.findUniqueOrThrow({
    where: { id: staff.branch.tenantId },
    select: { menuCurrency: true },
  });
  // ราคาในฟอร์มกลุ่มอยู่ในสกุลของเจ้าของแถว (ของเชน = สกุลเชน)
  const formCurrency = owner === "chain" ? tenant.menuCurrency : staff.branch.currency;
  const sameCurrency = tenant.menuCurrency === staff.branch.currency;

  return (
    <main className="min-h-0 flex-1 overflow-auto p-4 lg:p-6">
      <div className="mx-auto flex w-full max-w-[560px] flex-col gap-5">
        <div className="flex items-center justify-between gap-3">
          <span className="display text-[22px]">
            {t(isNew ? "admin.mod.addTitle" : "admin.mod.editTitle")}
          </span>
          <Link href="/admin/modifiers" className="btn btn-ghost h-10 text-[14px]">
            {t("common.cancel")}
          </Link>
        </div>

        {canEditGroup ? (
          <div className="panel p-4 sm:p-5">
            <ModifierGroupForm group={group} currency={formCurrency} owner={newOwner} />
          </div>
        ) : (
          <div className="panel flex flex-col gap-2 p-4 sm:p-5">
            <span className="tag tag-neutral self-start">{t("admin.menu.ownerChain")}</span>
            <span className="display text-[17px]">{group?.name}</span>
            <p className="kicker">{t("admin.item.chainReadOnly")}</p>
          </div>
        )}

        {/* ราคาของร้านนี้ — มีเฉพาะกลุ่มของเชน (ของร้านแก้ราคาในฟอร์มข้างบนได้เลย) */}
        {group && group.owner === "chain" ? (
          <div className="panel flex flex-col gap-3 p-4 sm:p-5">
            <span className="kicker">{t("admin.modifier.branchPrices")}</span>
            {group.modifiers
              .filter((modifier) => modifier.isAvailable)
              .map((modifier) => (
                <ModifierBranchPriceForm
                  key={modifier.id}
                  modifierId={modifier.id}
                  name={modifier.name}
                  price={modifier.branchSettings[0]?.price ?? null}
                  chainPrice={sameCurrency || modifier.priceDelta === 0 ? modifier.priceDelta : null}
                  currency={staff.branch.currency}
                />
              ))}
          </div>
        ) : null}

        {group && canEditGroup ? (
          <div className="panel flex flex-col gap-3 p-4 sm:p-5">
            <span className="kicker">{t("admin.mod.deleteTitle")}</span>
            <p className="text-[14px] text-[var(--color-neutral-700)]">{t("admin.mod.deleteHint")}</p>
            <DeleteButton entity="modifierGroup" id={group.id} name={group.name} />
          </div>
        ) : null}
      </div>
    </main>
  );
}
