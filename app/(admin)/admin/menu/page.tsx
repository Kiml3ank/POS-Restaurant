import Link from "next/link";
import { redirect } from "next/navigation";

import { LiveRefresh } from "@/components/live-refresh";
import { formatMoney } from "@/lib/money";
import { canAccessScreen, canEditChainMenu, canEditMenu } from "@/lib/rbac";
import { prisma } from "@/lib/server/db";
import { getT } from "@/lib/server/locale";
import { getMenuTree } from "@/lib/server/menu-admin";
import type { MenuOwner } from "@/lib/server/menu-scope";
import { getCurrentStaff } from "@/lib/server/staff-session";

import { AvailabilityToggle, MoveButtons } from "../_components/menu-forms";

/**
 * ลิสต์เมนูทั้งร้าน (โมดูล 04) — เมนูกลางของเชน + เมนูของร้านนี้
 *
 * ── ทำไมของหมดกดได้จากลิสต์เลย ไม่ต้องเข้าหน้าแก้ ─────────────────────
 * เพราะ "ของหมด" เป็นงานกลางกะที่ต้องกดเร็วที่สุดในทั้งโมดูล และเป็นสิ่งเดียวที่
 * พนักงานหน้าร้าน/ครัวทำได้ ถ้าต้องเข้าหน้าฟอร์มเต็มเพื่อพลิกบูลีนหนึ่งช่อง
 * สุดท้ายจะไม่มีใครกด แล้วลูกค้าจะสั่งของที่ไม่มี
 * · ของหมดบนเมนูเชน = หมดเฉพาะร้านนี้ (ดู setAvailability)
 *
 * แสดง **ของที่ขายไม่ได้อยู่ด้วย พร้อมเหตุผล** (ต่างจากหน้าลูกค้าที่กรองทิ้ง)
 * ราคาที่เห็นคือราคาที่ร้านนี้คิดจริง — อ่านจาก menu-resolve.ts ตัวเดียวกับตะกร้า
 */
export default async function AdminMenuPage() {
  const { t, tc } = await getT();
  const staff = await getCurrentStaff("admin");

  if (!staff || !canAccessScreen(staff.role, "admin")) {
    redirect("/admin/login");
  }

  const [categories, stations] = await Promise.all([
    getMenuTree(staff.branch),
    prisma.station.findMany({ where: { branchId: staff.branchId }, select: { code: true, name: true } }),
  ]);
  const stationName = new Map(stations.map((station) => [station.code, station.name]));
  const editBranch = canEditMenu(staff.role);
  const editChain = canEditChainMenu(staff.role);
  const canEditOwner = (owner: MenuOwner) => (owner === "chain" ? editChain : editBranch);
  const currency = staff.branch.currency;

  return (
    <main className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-[58px] flex-none flex-wrap items-center justify-between gap-3 border-b border-[var(--color-line)] px-4 py-3 lg:px-6">
        <div className="flex items-baseline gap-3">
          <span className="display text-[19px]">{t("admin.nav.menu")}</span>
          <span className="kicker">{tc("admin.menu.categories", categories.length)}</span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* คนอื่นแก้เมนูอยู่พร้อมกันได้ (ครัวกดของหมดจากอีกเครื่อง · เจ้าของแก้เมนูเชนจากอีกร้าน) */}
          <LiveRefresh src="/api/realtime?screen=admin" className="text-[var(--color-accent-700)]" />
          {/*
            เจ้าของเห็นสองทาง (ของเชน / ของร้านนี้) · ผู้จัดการสร้างได้แค่ของร้าน
            — ป้ายของปุ่มบอกขอบเขตตรง ๆ เพราะเพิ่มเมนูเชน = เพิ่มให้ทุกร้าน
          */}
          {editChain ? (
            <Link href="/admin/menu/category/new?owner=chain" className="btn btn-secondary h-10 text-[14px]">
              {t("admin.menu.addChainCategory")}
            </Link>
          ) : null}
          {editBranch ? (
            <Link href="/admin/menu/category/new?owner=branch" className="btn btn-secondary h-10 text-[14px]">
              {t(editChain ? "admin.menu.addBranchCategory" : "admin.menu.addCategory")}
            </Link>
          ) : null}
          {editChain && categories.length > 0 ? (
            <Link href="/admin/menu/item/new?owner=chain" className="btn btn-primary h-10 text-[14px]">
              {t("admin.menu.addChainItem")}
            </Link>
          ) : null}
          {editBranch && categories.length > 0 ? (
            <Link
              href="/admin/menu/item/new?owner=branch"
              className={`btn h-10 text-[14px] ${editChain ? "btn-secondary" : "btn-primary"}`}
            >
              {t(editChain ? "admin.menu.addBranchItem" : "admin.menu.addItem")}
            </Link>
          ) : null}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto p-4 lg:p-6">
        {categories.length === 0 ? (
          <div className="flex flex-col items-center gap-3 p-10 text-center">
            <p className="display text-[24px]">{t("admin.menu.emptyTitle")}</p>
            <p className="text-[var(--color-neutral-700)]">{t("admin.menu.emptyDetail")}</p>
            {editBranch ? (
              <Link
                href={`/admin/menu/category/new?owner=${editChain ? "chain" : "branch"}`}
                className="btn btn-primary mt-2 h-11"
              >
                {t("admin.menu.createFirst")}
              </Link>
            ) : (
              <p className="kicker">{t("admin.menu.cannotCreate")}</p>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-6">
            {categories.map((category) => (
              <section key={category.id} className="panel">
                <header className="panel-head flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div className="flex min-w-0 items-baseline gap-3">
                    <span className="display text-[17px]">{category.name}</span>
                    <OwnerTag owner={category.owner} t={t} />
                    <span className="kicker kicker-accent">
                      {tc("common.items", category.items.length)}
                    </span>
                    {category.isAvailable ? null : (
                      <span className="tag tag-neutral">{t("admin.menu.categoryOff")}</span>
                    )}
                  </div>

                  {canEditOwner(category.owner) ? (
                    <div className="flex items-center gap-2">
                      {/* ปิดหมวดของเชน = ปิดทุกร้าน จึงอยู่หลังสิทธิ์ของเชนเหมือนปุ่มแก้ */}
                      <AvailabilityToggle
                        entity="category"
                        id={category.id}
                        available={category.isAvailable}
                      />
                      <MoveButtons entity="category" id={category.id} />
                      <Link
                        href={`/admin/menu/category/${category.id}`}
                        className="btn btn-secondary h-9 px-3 text-[13px]"
                      >
                        {t("common.edit")}
                      </Link>
                    </div>
                  ) : null}
                </header>

                {category.items.length === 0 ? (
                  <p className="kicker px-4 py-4">{t("admin.menu.categoryEmpty")}</p>
                ) : (
                  <ul className="flex flex-col">
                    {category.items.map((item) => {
                      // เหตุผลอื่นนอกจากของหมด (ของหมดโชว์เป็นสถานะของปุ่มอยู่แล้ว)
                      const otherReasons = item.reasons.filter((reason) => reason !== "sold_out");

                      return (
                        <li
                          key={item.id}
                          className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-divider)] px-4 py-3 last:border-b-0"
                        >
                          <div className="flex min-w-0 flex-col gap-1">
                            <div className="flex flex-wrap items-baseline gap-2">
                              <span className="display text-[15px]">{item.name}</span>
                              <OwnerTag owner={item.owner} t={t} />
                              {otherReasons.map((reason) => (
                                <span key={reason} className="tag tag-accent">
                                  {t(`menu.reason.${reason}`)}
                                </span>
                              ))}
                            </div>
                            <span className="kicker">
                              {/* สถานีครัวต้องอ่านออกจากลิสต์ เพราะเมนูที่ตั้งสถานีผิด
                                  จะไปค้างรออยู่บนจอครัวที่ไม่มีใครดู */}
                              {item.stationCode === null
                                ? t("admin.menu.noStation")
                                : (stationName.get(item.stationCode) ?? item.stationCode)}
                              {item.groups.length > 0
                                ? ` · ${tc("admin.menu.optionGroups", item.groups.length)}`
                                : ""}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <span className="flex w-28 flex-col items-end">
                              <span className="display text-[15px] tabular-nums">
                                {item.price === null ? t("admin.menu.noPrice") : formatMoney(item.price, currency)}
                              </span>
                              {item.priceSource === "branch" ? (
                                <span className="kicker kicker-accent">{t("admin.menu.priceOverride")}</span>
                              ) : null}
                            </span>

                            {/*
                              ของเชน: สถานะของปุ่ม = ของหมด "ที่ร้านนี้" ไม่ใช่ isAvailable ของแถว
                              (แถวเชนที่ปิดคือ "เชนหยุดขาย" ซึ่งกดคืนได้จากหน้าเมนูเท่านั้น)
                            */}
                            <AvailabilityToggle
                              entity="menuItem"
                              id={item.id}
                              available={item.owner === "chain" ? !(item.setting?.soldOut ?? false) : item.isAvailable}
                            />

                            {editBranch ? (
                              <>
                                {canEditOwner(item.owner) ? <MoveButtons entity="menuItem" id={item.id} /> : null}
                                <Link
                                  href={`/admin/menu/item/${item.id}`}
                                  className="btn btn-secondary h-9 px-3 text-[13px]"
                                >
                                  {t("common.edit")}
                                </Link>
                              </>
                            ) : null}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}

/** ป้าย "Chuỗi / Riêng" — ทุกคนต้องรู้ว่าแก้แถวนี้กระทบกี่ร้าน */
function OwnerTag({
  owner,
  t,
}: {
  owner: MenuOwner;
  t: Awaited<ReturnType<typeof getT>>["t"];
}) {
  return (
    <span className={`tag ${owner === "chain" ? "tag-neutral" : "tag-accent"}`}>
      {t(owner === "chain" ? "admin.menu.ownerChain" : "admin.menu.ownerBranch")}
    </span>
  );
}
