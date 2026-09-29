import { redirect } from "next/navigation";

import { prisma } from "@/lib/server/db";
import { menuScopeFor } from "@/lib/server/menu-scope";
import { getSettings } from "@/lib/server/settings";

import { DeleteStationForm, StationForm } from "../_components/settings-forms";
import { EditableRow, loadSettingsStaff, SettingsDenied, SettingsHeader } from "../_components/settings-frame";

/**
 * สถานีครัว — เจ้าของร้าน/ผู้จัดการ · แต่ละสถานีพับไว้ กดชื่อเพื่อแก้ · ปุ่มเพิ่มสถานีพับไว้ท้ายรายการ
 */
export default async function StationSettingsPage() {
  const { staff, t, allowed } = await loadSettingsStaff();

  if (!allowed) {
    return (
      <SettingsDenied
        title={t("admin.settings.stationsTitle")}
        heading={t("common.cantViewPage")}
        detail={t("admin.settings.deniedDetail")}
      />
    );
  }

  const settings = await getSettings(staff.branchId);

  if (!settings) {
    redirect("/admin/menu");
  }

  const { stations } = settings;

  /**
   * สถานีที่ยังไม่เคยถูกใช้เลยเท่านั้นที่ลบได้ — นับที่นี่ครั้งเดียวแล้วส่งลงไป
   * ให้หน้าจอไม่ต้องวาดปุ่มที่กดแล้วขึ้น error แน่ ๆ (ตัวที่กันจริงอยู่ฝั่ง server)
   */
  const usage = await prisma.orderItem.groupBy({
    by: ["stationId"],
    where: { stationId: { in: stations.map((station) => station.id) } },
    _count: { _all: true },
  });
  // เมนูผูกสถานีด้วยรหัส (รวมเมนูเชนที่ร้านนี้มองเห็น) — ตรงกับด่านใน deleteStation()
  const menuUsage = await prisma.menuItem.groupBy({
    by: ["stationCode"],
    where: {
      stationCode: { in: stations.map((station) => station.code) },
      ...menuScopeFor(staff.branch),
    },
    _count: { _all: true },
  });
  const usedCodes = new Set(menuUsage.map((row) => row.stationCode));
  const usedStationIds = new Set([
    ...usage.map((row) => row.stationId).filter((id): id is string => id !== null),
    ...stations.filter((station) => usedCodes.has(station.code)).map((station) => station.id),
  ]);

  return (
    <main className="flex min-h-0 flex-1 flex-col">
      <SettingsHeader title={t("admin.settings.stationsTitle")} backLabel={t("common.back")} />

      <div className="min-h-0 flex-1 overflow-auto p-4 lg:p-6">
        <div className="mx-auto flex w-full max-w-[720px] flex-col gap-4">
          <span className="kicker px-1">{t("admin.settings.stationsNote")}</span>

          <ul className="panel flex flex-col px-5 py-1">
            {stations.map((station) => (
              <li key={station.id}>
                <EditableRow
                  title={
                    <>
                      <span className="display text-[15px]">{station.name}</span>
                      <span className="kicker">{station.code}</span>
                    </>
                  }
                  meta={
                    <span className={station.isActive ? "tag tag-neutral" : "tag"}>
                      {t(station.isActive ? "common.active" : "common.disabled")}
                    </span>
                  }
                >
                  <StationForm station={station} />
                  {usedStationIds.has(station.id) ? (
                    <span className="kicker">{t("admin.settings.used")}</span>
                  ) : (
                    <DeleteStationForm stationId={station.id} />
                  )}
                </EditableRow>
              </li>
            ))}
          </ul>

          <details className="panel group px-5 py-1">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 py-3 [&::-webkit-details-marker]:hidden">
              <span className="display text-[15px]">+ {t("admin.settings.addStation")}</span>
              <span aria-hidden className="text-[var(--color-neutral-700)] transition-transform group-open:rotate-90">
                ›
              </span>
            </summary>
            <div className="pb-4">
              <StationForm />
            </div>
          </details>
        </div>
      </div>
    </main>
  );
}
