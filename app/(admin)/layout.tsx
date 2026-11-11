import Link from "next/link";

import { branchDisplayName } from "@/lib/branch-name";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { canAccessScreen, canEditMenu, canManageChain, canViewDashboard, staffRoleKey } from "@/lib/rbac";
import { getT } from "@/lib/server/locale";
import { getCurrentStaff } from "@/lib/server/staff-session";

import { adminLogoutAction } from "./admin/actions";
import { AdminNav } from "./admin/_components/admin-nav";

/**
 * Layout ของหลังร้าน (โมดูล 04)
 *
 * `pos-skin` = design system ตัวเดียวกับเครื่องพนักงาน **ไม่มี skin ใหม่**
 * เพราะจอนี้เป็นงานประเภทเดียวกัน (พนักงานกดบนแท็บเล็ต/เดสก์ท็อปในร้าน)
 * ไม่ใช่จอมืดที่ต้องอ่านจากระยะไกลแบบครัว — ตรงนี้คือจุดเดียวที่แปะคลาสให้ทั้ง
 * route group ตามกฎใน CLAUDE.md **ห้ามย้าย token ขึ้น :root**
 *
 * `h-dvh overflow-hidden` ด้วยเหตุผลเดียวกับ (pos)/(kds) — หน้าใหม่ใน group นี้
 * ต้องใส่ `min-h-0` + `overflow-auto` เองเสมอ ไม่งั้นเนื้อหาโดนตัดหายแทนที่จะเลื่อนได้
 */
export default async function AdminLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const { t, locale } = await getT();
  const staff = await getCurrentStaff("admin");

  // หน้าใส่ PIN — ยังไม่มีใครล็อกอิน จึงไม่มีแถบหัวจอและไม่มีเมนูข้าง
  if (!staff || !canAccessScreen(staff.role, "admin")) {
    return <div className="pos-skin flex min-h-dvh flex-col">{children}</div>;
  }

  return (
    <div className="pos-skin flex h-dvh flex-col overflow-hidden">
      <header
        data-print-hide
        className="flex h-[58px] flex-none items-stretch border-b border-[var(--color-line)] lg:h-[66px]"
      >
        <Link
          href="/admin"
          className="flex flex-none items-center gap-2 border-r border-[var(--color-line)] px-4 transition-colors hover:bg-[var(--color-accent-100)] lg:gap-3 lg:px-6"
        >
          <span className="size-3.5 flex-none bg-[var(--color-accent)]" />
          <span className="display text-[17px] whitespace-nowrap">{t("admin.brand")}</span>
          {/*
            ชื่อสาขาที่กำลังจัดการ — **ทุกตำแหน่งต้องเห็น** ตั้งแต่ก้อนเชน เพราะเจ้าของสลับสาขาได้
            แล้วแถบนี้คือที่เดียวที่บอกว่ากำลังยืนอยู่ในนามสาขาไหน
          */}
          <span className="kicker hidden truncate sm:inline">{branchDisplayName(staff.branch, locale)}</span>
        </Link>

        {/*
          เจ้าของเชน: ทางลัดไปหน้าเชน (ก้อนเชน) — แยกออกจากลิงก์แบรนด์เพราะลิงก์ซ้อนลิงก์ไม่ได้
          · ซ่อนที่ <div> ครอบ ไม่ใช่ที่ตัวลิงก์ (กฎ specificity ของ .pos-skin)
          · **ตัด `sm` ออกเหลือ `xl`** เพราะที่ 768/1024 แถบหัวจอล้นกล่อง 114px/65px
            (ตัววัดข้อ 5 ของ audit:screens จับได้ — เชลล์ overflow-hidden ตัดทิ้งเงียบ ๆ)
            จอที่แคบกว่านั้นเข้าหน้าเชนจากลิงก์บนหน้าสรุปวันนี้ ซึ่งมีอยู่ทุกความกว้าง
        */}
        {canManageChain(staff.role) ? (
          <div className="hidden min-w-0 items-center border-r border-[var(--color-line)] px-4 xl:flex xl:px-6">
            <Link href="/admin/chain" className="kicker truncate whitespace-nowrap underline">
              {t("admin.chain.switch")}
            </Link>
          </div>
        ) : null}

        <div className="flex min-w-0 flex-1 items-center justify-end gap-3 px-4 lg:gap-6 lg:px-6">
          {/*
            ป้ายนี้ขึ้นเฉพาะคนที่ทำได้ไม่ครบ — คนที่กดปุ่มไม่เจอจะรู้ทันทีว่าเป็นเพราะสิทธิ์
            ไม่ใช่เพราะระบบเสีย · คนสิทธิ์เต็มไม่ต้องมีป้ายบอกว่า "ทำได้ทุกอย่าง"
          */}
          {canEditMenu(staff.role) ? null : (
            <span className="kicker hidden whitespace-nowrap sm:inline">
              {t("admin.access.soldOut")}
            </span>
          )}
          <span className="kicker hidden whitespace-nowrap lg:inline">
            {t(staffRoleKey(staff.role))}
          </span>
          <span className="display hidden truncate text-[15px] sm:inline">{staff.name}</span>

          {/* ซ่อนที่ <div> ครอบ (กฎ specificity ของ .pos-skin) — จอแคบสลับภาษาที่หน้าล็อกจอ */}
          <div className="hidden flex-none sm:block">
            <LocaleSwitcher />
          </div>

          <form action={adminLogoutAction} className="flex-none">
            <button type="submit" className="btn btn-secondary h-[38px] whitespace-nowrap">
              {t("staff.lockScreen")}
            </button>
          </form>
        </div>
      </header>

      {/*
        โครงเดียวกับ (pos)/layout.tsx เป๊ะ ๆ และต้องเป็นแบบนี้:

        1. **แถบเมนูมาก่อนเนื้อหาใน DOM เสมอ** แล้วให้ CSS ย้ายมันลงล่างจอตอน
           จอแคบด้วย `flex-col-reverse` — ไม่ใช่สลับลำดับใน DOM เอง
           (ลำดับ tab/screen reader ต้องเป็น เมนู → เนื้อหา ทั้งสองขนาดจอ)

        2. **`min-w-0` ที่กล่องเนื้อหาห้ามลืม** — flex item มี `min-width:auto`
           เป็นค่าเริ่มต้น ซึ่งแปลว่ามันหดต่ำกว่าความกว้างของลูกไม่ได้ พอมีตาราง
           หรือแถวยาว ๆ ข้างใน กล่องจะดันความกว้างจนล้น แล้วดันความสูงตามมาด้วย
           รอบแรกผมลืมข้อนี้ไป หน้า /admin/menu เลยเลื่อนทั้งหน้าได้
      */}
      <div className="flex min-h-0 flex-1 flex-col-reverse lg:flex-row">
        <AdminNav
          canGoToPos={canAccessScreen(staff.role, "pos")}
          canViewDashboard={canViewDashboard(staff.role)}
        />
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">{children}</div>
      </div>
    </div>
  );
}
