import { redirect } from "next/navigation";

import { BrandLogo } from "@/components/brand-logo";
import { DemoLoginHint, demoHintsEnabled } from "@/components/demo-login-hint";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { StaffLoginPanel } from "@/components/staff-login-panel";
import { canAccessScreen } from "@/lib/rbac";
import { getT } from "@/lib/server/locale";
import { getCurrentStaff } from "@/lib/server/staff-session";

import { kdsLoginAction } from "../actions";

/**
 * หน้าล็อกจอของจอครัว (บทที่ 8)
 *
 * ต้องมีหน้านี้แยกจาก /pos/login ไม่ใช่เพราะหน้าตา แต่เพราะ **ด่านสิทธิ์คนละด่าน**:
 * loginAction ของ POS จะเตะพนักงานครัวออกทันทีที่ล็อกอินสำเร็จ (ครัวไม่มีสิทธิ์
 * เข้าหน้า POS) ถ้าไม่มีหน้านี้ พนักงานครัวจะล็อกอินเข้าระบบไม่ได้เลยสักทาง
 *
 * แป้น PIN เป็น component ตัวเดียวกับ POS เป๊ะ ๆ (components/pin-form.tsx)
 * ต่างกันแค่ action ที่ส่งเข้าไป — กฎความยาว PIN, การไม่โชว์ตัวเลขจริง,
 * และการนับครั้งที่กรอกผิด จึงเป็นชุดเดียวกันทั้งระบบโดยอัตโนมัติ
 *
 * ก้อนเชน: แผงขวาเป็น StaffLoginPanel — เครื่องที่ยังไม่ได้ตั้งจะเห็นฟอร์มตั้งเครื่องแทนแป้น PIN
 */
export default async function KdsLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ setup?: string }>;
}) {
  const { t } = await getT();
  const staff = await getCurrentStaff("kds");
  const { setup } = await searchParams;

  if (staff && canAccessScreen(staff.role, "kds")) {
    redirect("/kds");
  }

  return (
    <main className="grid flex-1 grid-cols-1 xl:grid-cols-[1fr_620px]">
      <div className="flex min-w-0 flex-col justify-between gap-10 border-b border-[var(--color-line)] p-6 sm:p-10 xl:border-r xl:border-b-0 xl:p-16">
        {/* ต้องเลือกภาษาได้ตั้งแต่หน้านี้ — คนที่อ่านหน้าล็อกอินไม่ออกไปถึงปุ่มในแถบหัวจอไม่ได้ */}
        <div className="login-fade flex flex-wrap items-center justify-between gap-3">
          <p className="kicker kicker-accent">{t("kds.login.kicker")}</p>
          <LocaleSwitcher />
        </div>

        {/* คอลัมน์ซ้ายเหลือแค่โลโก้ร้าน (ผู้ใช้สั่ง 2026-12-09 แทนหัวเรื่องตัวโต + คำอธิบาย) · จอกว้างขยายเต็มคอลัมน์ */}
        <div className="login-logo flex flex-1 items-center justify-center py-2 xl:py-0">
          <BrandLogo className="w-[240px] sm:w-[380px] xl:w-full xl:max-w-[620px]" />
        </div>

        {/* กล่องล่างมีแค่คำใบ้ทดลอง — ปิดแล้วไม่เหลือเส้นคั่นลอย ๆ */}
        {demoHintsEnabled() ? (
          <div className="flex flex-col gap-3">
            <div className="rule" />
            <DemoLoginHint
              accounts={[
                { code: "004", pin: "4567", role: "KITCHEN" },
                { code: "001", pin: "1234", role: "OWNER" },
              ]}
            />
          </div>
        ) : null}
      </div>

      <div className="login-pane flex items-center justify-center bg-[var(--color-neutral-100)] p-5 sm:p-10 xl:p-14">
        <div className="w-full max-w-[440px]">
          <StaffLoginPanel
            screen="kds"
            action={kdsLoginAction}
            submitLabel={t("kds.login.submit")}
            setup={setup === "1"}
          />
        </div>
      </div>
    </main>
  );
}
