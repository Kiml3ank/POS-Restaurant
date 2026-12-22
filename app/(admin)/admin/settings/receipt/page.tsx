import { redirect } from "next/navigation";

import { branchTranslatedName } from "@/lib/branch-name";
import { canEditChainInfo } from "@/lib/rbac";
import { getSettings } from "@/lib/server/settings";

import { BusinessInfoForm } from "../_components/settings-forms";
import { loadSettingsStaff, SettingsDenied, SettingsHeader } from "../_components/settings-frame";

/**
 * ข้อมูลร้านบนใบเสร็จ — เจ้าของร้าน/ผู้จัดการ
 * (ชื่อกิจการ/เลขผู้เสียภาษีเป็นของทั้งเชน = เจ้าของเท่านั้น · ตัดสินที่ `canEditChainInfo()`)
 */
export default async function ReceiptSettingsPage() {
  const { staff, t, allowed } = await loadSettingsStaff();

  if (!allowed) {
    return (
      <SettingsDenied
        title={t("admin.settings.businessTitle")}
        heading={t("common.cantViewPage")}
        detail={t("admin.settings.deniedDetail")}
      />
    );
  }

  const settings = await getSettings(staff.branchId);

  if (!settings) {
    redirect("/admin/menu");
  }

  const { branch, tenant } = settings;

  return (
    <main className="flex min-h-0 flex-1 flex-col">
      <SettingsHeader title={t("admin.settings.businessTitle")} backLabel={t("common.back")} />

      <div className="min-h-0 flex-1 overflow-auto p-4 lg:p-6">
        <section className="panel mx-auto flex w-full max-w-[720px] flex-col gap-4 p-5">
          <span className="kicker">{t("admin.settings.businessNote")}</span>

          <BusinessInfoForm
            tenantName={tenant.name}
            taxId={tenant.taxId}
            branchName={branch.name}
            branchNameEn={branchTranslatedName(branch.translations, "en")}
            branchNameLo={branchTranslatedName(branch.translations, "lo")}
            addressLine={branch.addressLine}
            phone={branch.phone}
            receiptFooter={branch.receiptFooter}
            chainLocked={!canEditChainInfo(staff.role)}
          />
        </section>
      </div>
    </main>
  );
}
