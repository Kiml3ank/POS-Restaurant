import Link from "next/link";

import { branchDisplayName } from "@/lib/branch-name";
import { DeviceSetupForm } from "@/components/device-setup-form";
import { PinForm } from "@/components/pin-form";
import type { FormState } from "@/lib/form-state";
import type { StaffScreen } from "@/lib/rbac";
import { getT } from "@/lib/server/locale";
import { readDeviceOnRequest, readLastStaffOnDevice } from "@/lib/server/staff-session";

/**
 * แผงขวาของหน้าล็อกอินทั้งสามจอ (ก้อนเชน) — ตัดสินว่าจะโชว์ "ฟอร์มตั้งเครื่อง" หรือ "แป้น PIN"
 *
 *   - เครื่องยังไม่ได้ตั้ง            → ฟอร์มตั้งเครื่อง (ล็อกอินยังไม่ได้ เพราะไม่รู้ว่าอยู่สาขาไหน)
 *   - ตั้งแล้ว + `?setup=1`         → ฟอร์มตั้งเครื่อง พร้อมลิงก์ "ไม่เปลี่ยน"
 *   - ตั้งแล้ว                      → ชื่อสาขาของเครื่อง + แป้น PIN
 *
 * ชื่อสาขาอยู่เหนือแป้นเสมอ — พนักงานที่ทำงานสองร้านต้องเห็นทันทีว่ายืนอยู่เครื่องของร้านไหน
 * รวมไว้ที่เดียวด้วยเหตุผลเดียวกับ PinForm: สามหน้าต่างกันแค่ action กับข้อความบนปุ่ม
 */
export async function StaffLoginPanel({
  screen,
  action,
  submitLabel,
  setup,
}: {
  screen: StaffScreen;
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  submitLabel?: string;
  setup: boolean;
}) {
  const { t, locale } = await getT();
  const device = await readDeviceOnRequest();
  const loginPath = `/${screen}/login`;

  if (!device || setup) {
    return (
      <div className="flex w-full flex-col gap-5">
        <div className="flex flex-col gap-2">
          <p className="display text-[26px]">{t("device.title")}</p>
          <p className="leading-relaxed text-[var(--color-neutral-700)]">
            {t(device ? "device.changeIntro" : "device.intro")}
          </p>
        </div>
        <DeviceSetupForm screen={screen} keepHref={device ? loginPath : null} />
      </div>
    );
  }

  const lastStaff = await readLastStaffOnDevice(screen);

  return (
    <div className="flex w-full flex-col gap-4">
      {/*
        แถบเดียวแนวนอน ไม่ใช่ป้ายซ้อนสองบรรทัด — วัดแล้วแบบสองบรรทัดสูง 63px
        ซึ่งดันหน้าล็อกอินให้เลื่อนได้ที่ 1440x900 (เดิมพอดีจอ) · แบบนี้เหลือ ~40px
      */}
      <div className="flex items-center justify-between gap-3 border border-[var(--color-line)] px-4 py-2">
        <span className="flex min-w-0 items-baseline gap-2">
          <span className="kicker whitespace-nowrap">{t("device.branch")}</span>
          <span className="display truncate text-[15px]">{branchDisplayName({ name: device.branchName, translations: device.branchTranslations }, locale)}</span>
        </span>
        <Link href={`${loginPath}?setup=1`} className="kicker whitespace-nowrap underline">
          {t("device.change")}
        </Link>
      </div>

      <PinForm action={action} submitLabel={submitLabel} lastStaff={lastStaff} />
    </div>
  );
}
