import Link from "next/link";
import { ViewTransition } from "react";

import { branchDisplayName } from "@/lib/branch-name";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { OrderChime } from "@/components/order-chime";
import { salePointBasePath, salePointDisplayName } from "@/lib/sale-point";
import { getBillRequests } from "@/lib/server/bill-request";
import { getT } from "@/lib/server/locale";
import { latestCustomerOrderAt } from "@/lib/server/order-alerts";
import { countReadyItems } from "@/lib/server/serve-queue";
import { getCurrentStaff } from "@/lib/server/staff-session";

import { logoutAction } from "./pos/actions";
import { BillRequestBubble } from "./pos/_components/bill-request-bubble";
import { PosSidebar } from "./pos/_components/pos-sidebar";

/**
 * Layout ของเครื่องพนักงาน (POS) — แท็บเล็ต/จอสัมผัสแนวนอน
 *
 * แถบบนแสดงว่า "ตอนนี้ใครกดอยู่" ตลอดเวลา เพราะเครื่อง POS เครื่องเดียวถูกใช้
 * สลับกันทั้งกะ ถ้าไม่โชว์ชื่อไว้ พนักงานจะเผลอกดต่อจากคนก่อนหน้าโดยไม่รู้ตัว
 * แล้ว Order.placedByStaffId กับ AuditLog จะชี้ผิดคนทั้งกะ
 *
 * หน้าล็อกอินไม่มี staff จึงไม่มีทั้งแถบบนและแถบข้าง (getCurrentStaff คืน null)
 *
 * `pos-skin` คือคลาสที่เปิด design system "Organic" ให้ทั้ง subtree
 * (token อยู่ที่ app/globals.css) — อยู่ตรงนี้จุดเดียว หน้าอื่นนอก (pos)
 * จึงไม่ถูกแตะเลย ดูเหตุผลเต็มในคอมเมนต์หัวไฟล์ globals.css
 *
 * ตอนล็อกอินแล้วใช้ `h-dvh overflow-hidden` ไม่ใช่ `min-h-dvh` โดยตั้งใจ:
 * จอ POS ต้องไม่มี scrollbar ของทั้งหน้า แต่ให้แต่ละแพเนล (เมนู / ตะกร้า /
 * รายการบิล) เลื่อนของตัวเองแยกกัน — ตะกร้าและยอดรวมต้องอยู่กับที่เสมอ
 * ส่วนหน้าล็อกอินยังเป็น min-h-dvh เพราะจอเตี้ย ๆ ต้องเลื่อนลงไปหาแป้น PIN ได้
 */
export default async function PosLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const { t, locale } = await getT();
  const staff = await getCurrentStaff("pos");

  if (!staff) {
    return (
      <ViewTransition key="login" exit={LOGIN_SLIDE} default="none">
        <div className="pos-skin flex min-h-dvh flex-col">{children}</div>
      </ViewTransition>
    );
  }

  /**
   * โต๊ะที่ลูกค้ากด "Gọi thanh toán" — ลูกลอยบนทุกหน้าของ POS (ป้ายบนการ์ดโต๊ะเห็นเฉพาะคนที่อยู่หน้าผังโต๊ะ)
   * อยู่ที่ layout จึงวาดใหม่ทุกครั้งที่ `<LiveRefresh>` ของหน้าไหนก็ตามสั่ง refresh · นาทีที่รอเดินเองฝั่ง client (`<Elapsed>`)
   */
  const billRequests = (await getBillRequests(staff.branchId)).map((request) => {
    const table = { id: request.tableId, name: request.tableName, kind: request.kind };

    return {
      key: request.sessionId,
      href: `${salePointBasePath(table, { id: request.sessionId })}/bill`,
      label: salePointDisplayName(table, { queueNumber: request.queueNumber }, t),
      since: request.requestedAt.getTime(),
      waitedMinutes: request.waitedMinutes,
    };
  });

  // เสียงเมื่อลูกค้าส่งออร์เดอร์จาก QR — อยู่ที่ layout เหตุผลเดียวกับลูกลอยเช็คบิล (ทุกหน้า POS ได้ยิน)
  // ตัวเลขบนโมดูล "พร้อมเสิร์ฟ" ของแถบข้าง — layout วาดใหม่ทุก refresh จึงสดเท่าลูกลอยเช็คบิล
  const [customerOrderAt, readyCount] = await Promise.all([
    latestCustomerOrderAt(staff.branchId),
    countReadyItems(staff.branchId),
  ]);

  return (
    <ViewTransition key="shell" enter={LOGIN_SLIDE} default="none">
    <div className="pos-skin flex h-dvh flex-col overflow-hidden">
      {/* data-print-hide: แถบนี้เป็นของ "หน้าจอ" ไม่ใช่ของ "เอกสาร" — ใบเสร็จบทที่ 12
          พิมพ์จากในเชลล์นี้ ถ้าไม่แปะ แถบจะติดไปบนกระดาษความร้อนด้วย (globals.css @media print) */}
      <header
        data-print-hide
        className="flex h-[58px] flex-none items-stretch border-b border-[var(--color-line)] lg:h-[66px]"
      >
        <Link
          href="/pos"
          className="flex flex-none items-center gap-2 border-r border-[var(--color-line)] px-4 lg:w-[92px] lg:justify-center lg:px-0 xl:w-[268px] xl:justify-start xl:gap-3 xl:px-6"
        >
          <span className="size-3.5 flex-none bg-[var(--color-accent)]" />
          <span className="display text-[17px]">{t("nav.pos")}</span>
          {/* ชื่อสาขาเป็นข้อมูลยืนยัน ไม่ใช่ข้อมูลที่ต้องอ่านทุกวินาที — จอแคบตัดทิ้งก่อน */}
          <span className="kicker hidden truncate sm:inline lg:hidden xl:inline">{branchDisplayName(staff.branch, locale)}</span>
        </Link>

        <div className="flex min-w-0 flex-1 items-center justify-end gap-3 px-4 lg:gap-6 lg:px-6">
          <span className="display truncate text-[15px]">{staff.name}</span>

          {/* ปุ่มเสียงซ่อนที่ < sm (หัวจอ 390px ล้น — วัดแล้ว) แต่ component ยัง mount อยู่ เสียงจึงยังดังบนจอแคบ */}
          <div className="hidden flex-none sm:block">
            <OrderChime at={customerOrderAt} showToggle />
          </div>

          {/* ซ่อนที่ <div> ครอบ ไม่ใช่ที่ตัวปุ่ม (กฎ specificity ของ .pos-skin) —
              จอแคบกว่า sm สลับภาษาได้ที่หน้าล็อกจอ (เหตุผลเดียวกับแถบจอครัว) */}
          <div className="hidden flex-none sm:block">
            <LocaleSwitcher />
          </div>

          <form action={logoutAction} className="flex-none">
            <button type="submit" className="btn btn-secondary h-[38px] whitespace-nowrap">
              {t("staff.lockScreen")}
            </button>
          </form>
        </div>
      </header>

      {/*
        `flex-col-reverse lg:flex-row` — ใน DOM แถบโมดูลมาก่อนเนื้อหาเสมอ
        (ลำดับที่ถูกสำหรับ screen reader และปุ่ม tab: เมนู → เนื้อหา)
        แล้วให้ CSS เป็นคนย้ายมันไปไว้ "ล่างจอ" ตอนจอแคบ ไม่ใช่สลับลำดับใน DOM
        — ถ้าสลับใน DOM จอกว้างจะกลายเป็น tab เจอเนื้อหาก่อนเมนู ซึ่งกลับด้านกัน
      */}
      <div className="flex min-h-0 flex-1 flex-col-reverse lg:flex-row">
        <PosSidebar role={staff.role} readyCount={readyCount} />
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">{children}</div>
      </div>

      <BillRequestBubble requests={billRequests} />
    </div>
    </ViewTransition>
  );
}

/**
 * ล็อกอินสำเร็จ → หน้าล็อกอินเลื่อนออกซ้าย เชลล์ POS เลื่อนเข้าจากขวา (ผู้ใช้ขอ 2026-12-21 "after enter can do a slide")
 * ชนิด "login-enter" ใส่ที่ `pin-form.tsx` ก่อนเรียก action · CSS `.login-slide` ใน globals.css
 * ล็อกอินไม่ผ่าน = ไม่มีฝั่งไหนเข้า/ออก จึงไม่มีอะไรเลื่อน
 * **ต้องมี key คนละค่า** — สองฝั่งอยู่ตำแหน่งเดียวกันใน layout เดียว ไม่มี key = React ถือเป็น "อัปเดต" ไม่ใช่เข้า/ออก
 */
const LOGIN_SLIDE = { "login-enter": "login-slide", default: "none" } as const;
