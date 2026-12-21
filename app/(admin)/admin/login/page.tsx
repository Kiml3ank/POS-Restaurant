import { redirect } from "next/navigation";

import { BrandLogo } from "@/components/brand-logo";
import { DemoLoginHint } from "@/components/demo-login-hint";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { StaffLoginPanel } from "@/components/staff-login-panel";
import { canAccessScreen } from "@/lib/rbac";
import { getT } from "@/lib/server/locale";
import { getCurrentStaff } from "@/lib/server/staff-session";

import { adminLoginAction } from "../actions";

/**
 * หน้าล็อกจอของหลังร้าน (โมดูล 04)
 *
 * ต้องมีหน้านี้แยกจาก /pos/login และ /kds/login เพราะ **cookie คนละใบ** —
 * เครื่องที่ล็อกอิน POS ไว้แล้วต้องยังถูกถามหา PIN ตอนเปิดหลังร้าน
 * (เหตุผลเต็มอยู่ใน lib/staff-session-cookie.ts)
 *
 * ต่างจากอีกสองจอตรงที่ **ทุกตำแหน่งล็อกอินผ่าน** เพราะทุกคนต้องกดของหมดได้
 * — สิ่งที่ต่างกันคือกดปุ่มไหนได้บ้างหลังเข้ามาแล้ว ไม่ใช่เข้าได้หรือไม่ได้
 *
 * ก้อนเชน: แผงขวาเป็น StaffLoginPanel — เครื่องที่ยังไม่ได้ตั้งจะเห็นฟอร์มตั้งเครื่องแทนแป้น PIN
 */
export default async function AdminLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ setup?: string }>;
}) {
  const { t } = await getT();
  const staff = await getCurrentStaff("admin");
  const { setup } = await searchParams;

  if (staff && canAccessScreen(staff.role, "admin")) {
    redirect("/admin/menu");
  }

  return (
    <main className="grid flex-1 grid-cols-1 xl:grid-cols-[1fr_620px]">
      <div className="flex min-w-0 flex-col justify-between gap-10 border-b border-[var(--color-line)] p-6 sm:p-10 xl:border-r xl:border-b-0 xl:p-16">
        {/* ต้องเลือกภาษาได้ตั้งแต่หน้านี้ — คนที่อ่านหน้าล็อกอินไม่ออกไปถึงปุ่มในแถบหัวจอไม่ได้ */}
        <div className="login-fade flex flex-wrap items-center justify-between gap-3">
          <p className="kicker kicker-accent">{t("admin.login.kicker")}</p>
          <LocaleSwitcher />
        </div>

        {/* คอลัมน์ซ้ายเหลือแค่โลโก้ร้าน (ผู้ใช้สั่ง 2026-12-09 แทนหัวเรื่องตัวโต + คำอธิบาย) · จอกว้างขยายเต็มคอลัมน์ */}
        <div className="login-logo flex flex-1 items-center justify-center py-2 xl:py-0">
          <BrandLogo className="w-[240px] sm:w-[380px] xl:w-full xl:max-w-[620px]" />
        </div>

        <div className="flex flex-col gap-3">
          <div className="rule" />
          <p className="kicker">{t("admin.login.auditNote")}</p>
          <DemoLoginHint
            accounts={[
              { code: "001", pin: "1234", role: "OWNER" },
              { code: "002", pin: "2345", role: "CASHIER" },
            ]}
          />
        </div>
      </div>

      <div className="login-pane flex items-center justify-center bg-[var(--color-neutral-100)] p-5 sm:p-10 xl:p-14">
        <div className="w-full max-w-[440px]">
          <StaffLoginPanel
            screen="admin"
            action={adminLoginAction}
            submitLabel={t("admin.login.submit")}
            setup={setup === "1"}
          />
        </div>
      </div>
    </main>
  );
}
