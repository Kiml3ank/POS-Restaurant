import { redirect } from "next/navigation";

import { formatBp } from "@/lib/bill";
import { canEditTaxSettings } from "@/lib/rbac";
import { getSettings } from "@/lib/server/settings";

import { TaxSettingsForm } from "../_components/settings-forms";
import { loadSettingsStaff, SettingsDenied, SettingsHeader } from "../_components/settings-frame";

/**
 * อัตราภาษี/ค่าบริการ/สกุลเงิน — **เจ้าของร้านเท่านั้น** (เปลี่ยนยอดที่ลูกค้าจ่าย)
 *
 * ผู้จัดการเปิดหน้านี้ได้และ **เห็นค่าปัจจุบัน** แต่แก้ไม่ได้ — ต้องรู้ว่าร้านคิด VAT กี่เปอร์เซ็นต์เพื่อตอบลูกค้า
 */
export default async function TaxSettingsPage() {
  const { staff, t, allowed } = await loadSettingsStaff();

  if (!allowed) {
    return (
      <SettingsDenied
        title={t("admin.settings.taxTitle")}
        heading={t("common.cantViewPage")}
        detail={t("admin.settings.deniedDetail")}
      />
    );
  }

  const settings = await getSettings(staff.branchId);

  if (!settings) {
    redirect("/admin/menu");
  }

  const { branch, paymentCount } = settings;

  return (
    <main className="flex min-h-0 flex-1 flex-col">
      <SettingsHeader title={t("admin.settings.taxTitle")} backLabel={t("common.back")} />

      <div className="min-h-0 flex-1 overflow-auto p-4 lg:p-6">
        <section className="panel mx-auto flex w-full max-w-[720px] flex-col gap-4 p-5">
          <span className="kicker">{t("admin.settings.taxNote")}</span>

          <TaxSettingsForm
            vatRateBp={branch.vatRateBp}
            serviceChargeBp={branch.serviceChargeBp}
            staffMealDiscountBp={branch.staffMealDiscountBp}
            pricesIncludeVat={branch.pricesIncludeVat}
            currency={branch.currency}
            timezone={branch.timezone}
            currencyLocked={paymentCount > 0}
            disabledReason={
              canEditTaxSettings(staff.role)
                ? undefined
                : t("admin.settings.ratesReadonly", {
                    vat: formatBp(branch.vatRateBp),
                    service: formatBp(branch.serviceChargeBp),
                    meal: formatBp(branch.staffMealDiscountBp),
                  })
            }
          />
        </section>
      </div>
    </main>
  );
}
