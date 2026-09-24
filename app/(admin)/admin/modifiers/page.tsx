import Link from "next/link";
import { redirect } from "next/navigation";

import { formatMoneyDelta } from "@/lib/money";
import { canAccessScreen, canEditChainMenu, canEditMenu } from "@/lib/rbac";
import { prisma } from "@/lib/server/db";
import { getT } from "@/lib/server/locale";
import { getModifierGroups } from "@/lib/server/menu-admin";
import { getCurrentStaff } from "@/lib/server/staff-session";

import { AvailabilityToggle, MoveButtons } from "../_components/menu-forms";

/**
 * ลิสต์กลุ่มตัวเลือก (โมดูล 04)
 *
 * กลุ่มเดียวใช้ได้หลายเมนู (many-to-many) หน้านี้จึงบอก "ผูกอยู่กี่เมนู" เสมอ —
 * เพราะการแก้กลุ่มหนึ่งครั้งกระทบทุกเมนูที่ใช้มัน ซึ่งเป็นเรื่องที่คนกดต้องรู้ก่อน
 * ไม่ใช่รู้ตอนลูกค้าโทรมาบ่นว่าเมนูอื่นเปลี่ยนไปด้วย
 */
export default async function AdminModifiersPage() {
  const { t, tc } = await getT();
  const staff = await getCurrentStaff("admin");

  if (!staff || !canAccessScreen(staff.role, "admin")) {
    redirect("/admin/login");
  }

  const [groups, tenant] = await Promise.all([
    getModifierGroups(staff.branch),
    prisma.tenant.findUniqueOrThrow({ where: { id: staff.branch.tenantId }, select: { menuCurrency: true } }),
  ]);
  const editable = canEditMenu(staff.role);
  const editChain = canEditChainMenu(staff.role);
  const currency = staff.branch.currency;
  const sameCurrency = tenant.menuCurrency === currency;

  /**
   * ราคาตัวเลือกที่ร้านนี้คิดจริง — กติกาเดียวกับ menu-resolve.ts (ราคาร้าน → ราคาเชนถ้าสกุลตรงหรือเป็น 0)
   * หน้านี้อ่านแถวดิบเพราะต้องเห็นตัวเลือกที่ปิดอยู่ด้วย จึงคิดซ้ำแบบย่อที่นี่เพื่อแสดงผลเท่านั้น
   * (ตะกร้าคิดจาก resolve เสมอ)
   */
  const priceHere = (modifier: (typeof groups)[number]["modifiers"][number], groupOwner: "chain" | "branch") =>
    groupOwner === "branch"
      ? modifier.priceDelta
      : (modifier.branchSettings[0]?.price ??
        (sameCurrency || modifier.priceDelta === 0 ? modifier.priceDelta : null));

  return (
    <main className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-[58px] flex-none flex-wrap items-center justify-between gap-3 border-b-2 border-[var(--color-text)] px-4 py-3 lg:px-6">
        <div className="flex items-baseline gap-3">
          <span className="display text-[19px]">{t("admin.nav.options")}</span>
          <span className="kicker">{tc("admin.mod.groups", groups.length)}</span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {editChain ? (
            <Link href="/admin/modifiers/new?owner=chain" className="btn btn-primary h-10 text-[14px]">
              {t("admin.menu.ownerChain")} · {t("admin.mod.add")}
            </Link>
          ) : null}
          {editable ? (
            <Link
              href="/admin/modifiers/new?owner=branch"
              className={`btn h-10 text-[14px] ${editChain ? "btn-secondary" : "btn-primary"}`}
            >
              {editChain ? `${t("admin.menu.ownerBranch")} · ${t("admin.mod.add")}` : t("admin.mod.add")}
            </Link>
          ) : null}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto p-4 lg:p-6">
        {groups.length === 0 ? (
          <div className="flex flex-col items-center gap-3 p-10 text-center">
            <p className="display text-[24px]">{t("admin.mod.emptyTitle")}</p>
            <p className="max-w-[420px] text-[var(--color-neutral-700)]">{t("admin.mod.emptyDetail")}</p>
            {editable ? (
              <Link href="/admin/modifiers/new" className="btn btn-primary mt-2 h-11">
                {t("admin.mod.createFirst")}
              </Link>
            ) : null}
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {groups.map((group) => (
              <section key={group.id} className="panel">
                <header className="panel-head flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div className="flex min-w-0 flex-wrap items-baseline gap-2">
                    <span className="display text-[17px]">{group.name}</span>
                    <span className={`tag ${group.owner === "chain" ? "tag-neutral" : "tag-accent"}`}>
                      {t(group.owner === "chain" ? "admin.menu.ownerChain" : "admin.menu.ownerBranch")}
                    </span>
                    {group.required ? <span className="tag tag-accent">{t("item.required")}</span> : null}
                    <span className="kicker kicker-accent">
                      {tc("admin.mod.summary", group._count.menuItems, {
                        min: group.minSelect,
                        max: group.maxSelect,
                      })}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {/* ปิดกลุ่มของเชน = ปิดทุกร้าน → ต้องเป็นเจ้าของเชน */}
                    {group.owner === "branch" || editChain ? (
                      <AvailabilityToggle
                        entity="modifierGroup"
                        id={group.id}
                        available={group.isActive}
                      />
                    ) : null}
                    {editable ? (
                      <>
                        {group.owner === "branch" || editChain ? (
                          <MoveButtons entity="modifierGroup" id={group.id} />
                        ) : null}
                        {/* ผู้จัดการเปิดกลุ่มเชนได้เพื่อตั้งราคาของร้าน (ฟอร์มกลุ่มเป็นอ่านอย่างเดียว) */}
                        <Link
                          href={`/admin/modifiers/${group.id}`}
                          className="btn btn-secondary h-9 px-3 text-[13px]"
                        >
                          {t("common.edit")}
                        </Link>
                      </>
                    ) : null}
                  </div>
                </header>

                <ul className="flex flex-col">
                  {group.modifiers.map((modifier) => {
                    const price = priceHere(modifier, group.owner);
                    const chainStopped = group.owner === "chain" && !modifier.isAvailable;

                    return (
                      <li
                        key={modifier.id}
                        className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-divider)] px-4 py-2.5 last:border-b-0"
                      >
                        <span className="flex flex-wrap items-baseline gap-2 text-[15px]">
                          {modifier.name}
                          {chainStopped ? (
                            <span className="tag tag-accent">{t("menu.reason.chain_stopped")}</span>
                          ) : null}
                          {modifier.branchSettings[0]?.price != null ? (
                            <span className="kicker kicker-accent">{t("admin.menu.priceOverride")}</span>
                          ) : null}
                        </span>

                        <div className="flex items-center gap-2">
                          <span className="w-24 text-right text-[14px] tabular-nums">
                            {/* ส่วนต่าง 0 ไม่ต้องเขียนอะไรเลย — "+฿0.00" คือ noise
                                ที่ทำให้ตัวเลือกที่มีราคาจริงกลืนไปกับตัวที่ไม่มี */}
                            {price === null ? t("admin.menu.noPrice") : formatMoneyDelta(price, currency)}
                          </span>
                          {/* ของเชน: ปุ่มคือของหมด "ที่ร้านนี้" */}
                          {chainStopped ? null : (
                            <AvailabilityToggle
                              entity="modifier"
                              id={modifier.id}
                              available={
                                group.owner === "chain"
                                  ? !(modifier.branchSettings[0]?.soldOut ?? false)
                                  : modifier.isAvailable
                              }
                            />
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
