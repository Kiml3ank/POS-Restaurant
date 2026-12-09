import Link from "next/link";
import { redirect } from "next/navigation";

import { formatBp } from "@/lib/bill";
import { isDineIn } from "@/lib/sale-point";
import { getSettings } from "@/lib/server/settings";

import { loadSettingsStaff, SettingsDenied, SettingsHeader } from "./_components/settings-frame";

/**
 * ตั้งค่าร้าน — **หน้ารายการหัวข้อ** (spec §22 §23 §24)
 *
 * เดิมเป็นหน้ายาวหน้าเดียวที่วางฟอร์มทุกแผงเรียงกัน ผู้ใช้บอกว่าต้องอ่านไล่ทั้งหน้ากว่าจะเจอที่จะแก้
 * (2026-09-28) → หน้านี้เหลือแค่รายการหัวข้อ แต่ละแถวบอก "ค่าปัจจุบัน" สั้น ๆ แล้วกดเข้าหน้าย่อย:
 *   1. `/tax`         อัตราภาษี/ค่าบริการ/สกุลเงิน — แก้ได้เฉพาะเจ้าของร้าน (คนอื่นเห็นค่าอย่างเดียว)
 *   2. `/receipt`     ข้อมูลร้านบนใบเสร็จ
 *   3. `/stations`    สถานีครัว
 *   4. `/sale-points` จุดขาย (โต๊ะ/เคาน์เตอร์/ช่องไรเดอร์) + พิมพ์ QR
 */
export default async function SettingsPage() {
  const { staff, t, tc, allowed } = await loadSettingsStaff();

  if (!allowed) {
    return (
      <SettingsDenied
        title={t("admin.nav.settings")}
        heading={t("common.cantViewPage")}
        detail={t("admin.settings.deniedDetail")}
      />
    );
  }

  const settings = await getSettings(staff.branchId);

  if (!settings) {
    redirect("/admin/menu");
  }

  const { branch, stations, tables } = settings;
  const dineIn = tables.filter((table) => isDineIn(table.kind)).length;

  const topics = [
    {
      href: "/admin/settings/tax",
      title: t("admin.settings.taxTitle"),
      summary: t("admin.settings.taxSummary", {
        vat: formatBp(branch.vatRateBp),
        service: formatBp(branch.serviceChargeBp),
        currency: branch.currency,
      }),
    },
    {
      href: "/admin/settings/receipt",
      title: t("admin.settings.businessTitle"),
      summary: [branch.name, branch.addressLine, branch.phone].filter(Boolean).join(" · "),
    },
    {
      href: "/admin/settings/stations",
      title: t("admin.settings.stationsTitle"),
      summary: stations.map((station) => station.name).join(" · ") || tc("admin.settings.stationCount", 0),
    },
    {
      href: "/admin/settings/sale-points",
      title: t("admin.settings.tablesTitle"),
      summary: `${tc("admin.settings.salePointCount", tables.length)} · ${tc("admin.settings.dineInCount", dineIn)}`,
    },
    {
      href: "/admin/settings/qr",
      title: t("admin.qr.title"),
      summary: t("admin.settings.qrSummary"),
    },
  ];

  return (
    <main className="flex min-h-0 flex-1 flex-col">
      <SettingsHeader
        title={t("admin.nav.settings")}
        aside={
          <span className="kicker">
            {branch.name} · {branch.currency} · {branch.timezone}
          </span>
        }
      />

      <div className="min-h-0 flex-1 overflow-auto p-4 lg:p-6">
        <div className="mx-auto flex w-full max-w-[720px] flex-col gap-3">
          <ul className="panel flex flex-col px-2 py-1">
            {topics.map((topic) => (
              <li key={topic.href} className="border-b border-[var(--color-line)] last:border-b-0">
                <Link
                  href={topic.href}
                  className="flex min-h-[72px] items-center justify-between gap-3 rounded-[var(--radius-md)] px-3 py-3 hover:bg-[var(--color-page)]"
                >
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="display text-[17px]">{topic.title}</span>
                    <span className="truncate text-[14px] text-[var(--color-neutral-700)]">{topic.summary}</span>
                  </span>
                  <span aria-hidden className="flex-none text-[22px] text-[var(--color-neutral-700)]">
                    ›
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="kicker px-1">{t("admin.settings.note")}</p>
        </div>
      </div>
    </main>
  );
}
