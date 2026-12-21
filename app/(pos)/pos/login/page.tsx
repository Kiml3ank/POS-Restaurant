import { redirect } from "next/navigation";

import { BrandLogo } from "@/components/brand-logo";
import { DemoLoginHint, demoHintsEnabled } from "@/components/demo-login-hint";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { StaffLoginPanel } from "@/components/staff-login-panel";
import { canAccessScreen } from "@/lib/rbac";
import { getT } from "@/lib/server/locale";
import { getCurrentStaff } from "@/lib/server/staff-session";

import { loginAction } from "../actions";

/**
 * หน้าล็อกจอของเครื่อง POS (บทที่ 13 ส่วนที่ดึงมาทำก่อน)
 *
 * ล็อกอินด้วยรหัสพนักงาน + PIN สั้น ไม่ใช่อีเมล/รหัสผ่าน เพราะหน้าร้านต้อง
 * สลับคนกดได้ในไม่กี่วินาที — ราคาที่จ่ายคือต้องมี rate limit + AuditLog กำกับ
 * (ดู lib/server/staff-session.ts)
 *
 * เลย์เอาต์สองคอลัมน์ยืมจาก design "Cafe POS" ตรง ๆ แต่ **ไม่เอาลิสต์รายชื่อ
 * พนักงานที่กดเลือกได้มาด้วย** — จอนี้อยู่ในที่ที่ลูกค้ามองเห็น การโชว์รายชื่อ
 * ทั้งกะคือการแจกครึ่งหนึ่งของข้อมูลที่ต้องใช้ล็อกอินให้ฟรี และขัดกับที่
 * loginStaff() ตั้งใจตอบข้อความเดียวกันทั้งกรณีรหัสผิดและ PIN ผิด
 *
 * สิ่งที่โชว์แทนคือ **ชื่อคนล่าสุดที่ใช้เครื่องนี้เครื่องเดียว** (จาก cookie ของ
 * เครื่อง ไม่ใช่ query รายชื่อพนักงาน) และไม่โชว์รหัสพนักงานคู่กัน —
 * ตอบคำถาม "รับกะต่อจากใคร" ได้โดยไม่กลายเป็นรายชื่อให้ไล่สุ่ม
 * รายละเอียดการแลกได้แลกเสียอยู่ที่ lib/last-staff-cookie.ts
 *
 * หัวเรื่องใหญ่แปลตามภาษาแล้ว ("ĐIỂM / BÁN HÀNG") — เดิมตรึงเป็นอังกฤษเพราะ
 * line-height 0.92 ตัดหัว-หางสระไทยขาด ส่วนวรรณยุกต์ซ้อนของเวียดนาม (Ể Ế) ตรวจจาก
 * screenshot จริงแล้วว่าวาดครบ: เครื่องหมายบรรทัดแรกล้นขึ้นไปในช่องว่างเหนือหัวเรื่อง
 * และบรรทัดสองไม่ชนบรรทัดแรกเพราะตัวพิมพ์ใหญ่ไม่มีหาง · **ถ้าลด gap เหนือหัวเรื่อง
 * หรือใส่ overflow-hidden ให้กล่องนี้ ต้องถ่ายภาพตรวจใหม่** ตัววัดตัวเลขมองไม่เห็นเรื่องนี้
 *
 * ก้อนเชน: แผงขวาเป็น StaffLoginPanel — เครื่องที่ยังไม่ได้ตั้งจะเห็นฟอร์มตั้งเครื่องแทนแป้น PIN
 */
export default async function PosLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ setup?: string }>;
}) {
  const { t } = await getT();
  const staff = await getCurrentStaff("pos");
  const { setup } = await searchParams;

  if (staff && canAccessScreen(staff.role, "pos")) {
    redirect("/pos");
  }

  return (
    <main className="grid flex-1 grid-cols-1 xl:grid-cols-[1fr_620px]">
      <div className="flex min-w-0 flex-col justify-between gap-10 border-b border-[var(--color-line)] p-6 sm:p-10 xl:border-r xl:border-b-0 xl:p-16">
        {/* ต้องเลือกภาษาได้ตั้งแต่หน้านี้ — คนที่อ่านหน้าล็อกอินไม่ออกไปถึงปุ่มในแถบหัวจอไม่ได้ */}
        <div className="login-fade flex flex-wrap items-center justify-between gap-3">
          <p className="kicker kicker-accent">{t("pos.login.kicker")}</p>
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
                { code: "001", pin: "1234", role: "OWNER" },
                { code: "002", pin: "2345", role: "CASHIER" },
                { code: "003", pin: "3456", role: "SERVER" },
              ]}
            />
          </div>
        ) : null}
      </div>

      <div className="login-pane flex items-center justify-center bg-[var(--color-neutral-100)] p-5 sm:p-10 xl:p-14">
        <div className="w-full max-w-[440px]">
          <StaffLoginPanel screen="pos" action={loginAction} setup={setup === "1"} />
        </div>
      </div>
    </main>
  );
}
