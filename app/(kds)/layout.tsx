import Link from "next/link";

import { branchDisplayName } from "@/lib/branch-name";
import { LiveRefresh } from "@/components/live-refresh";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { canAccessScreen, staffRoleKey } from "@/lib/rbac";
import { getT } from "@/lib/server/locale";
import { latestKitchenOrderAt } from "@/lib/server/order-alerts";
import { OrderChime } from "@/components/order-chime";
import { getCurrentStaff } from "@/lib/server/staff-session";

import { kdsLogoutAction } from "./kds/actions";

/**
 * Layout ของจอครัว (KDS) — บทที่ 8
 *
 * `pos-skin kds-skin` = design system ตัวเดียวกับเครื่องพนักงาน แต่กลับสีเป็น
 * โหมดมืด (ดูเหตุผลเต็มในหัวข้อ KDS ที่ท้าย app/globals.css) ตรงนี้คือจุดเดียว
 * ที่แปะคลาสให้ทั้ง route group ตามกฎใน CLAUDE.md — ห้ามย้าย token ขึ้น :root
 *
 * ── ไฟ "สดอยู่" บนแถบหัวจอ ─────────────────────────────────────────────
 * อยู่ที่ layout ไม่ใช่ที่ page เพราะสาย SSE ต้องไม่ถูกตัดแล้วต่อใหม่ทุกครั้งที่
 * ครัวสลับแท็บสถานี (layout ไม่ re-mount ตอนเปลี่ยน page ใน group เดียวกัน)
 * ถ้าเผลอย้ายไปไว้ใน page.tsx จะได้จอที่ "กำลังต่อ..." กะพริบทุกครั้งที่กดแท็บ
 *
 * และมันไม่ใช่ของประดับ: จอที่ค้างภาพเมื่อยี่สิบนาทีที่แล้วกับจอที่สดอยู่
 * หน้าตาเหมือนกันเป๊ะเมื่อครัวไม่ยุ่ง ครัวต้องมีทางรู้ว่ากำลังมองของจริงอยู่ไหม
 * โดยไม่ต้องเดินไปกดอะไรสักอย่างเพื่อทดสอบ
 *
 * `h-dvh overflow-hidden` ด้วยเหตุผลเดียวกับ (pos)/layout.tsx — หน้าใหม่ใน
 * group นี้ต้องใส่ `min-h-0` + `overflow-auto` เองเสมอ ไม่งั้นเนื้อหาโดนตัดหาย
 */
export default async function KdsLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const { t, locale } = await getT();
  const staff = await getCurrentStaff("kds");

  // หน้าใส่ PIN — ยังไม่มีใครล็อกอิน จึงไม่มีแถบหัวจอและไม่มีสาย SSE
  if (!staff || !canAccessScreen(staff.role, "kds")) {
    return <div className="pos-skin kds-skin flex min-h-dvh flex-col">{children}</div>;
  }

  // เสียงเมื่อมีตั๋วใหม่เข้าครัว (feedback อาจารย์ 2026-11-07) — layout วาดใหม่ทุกครั้งที่ <LiveRefresh> สั่ง refresh
  const kitchenOrderAt = await latestKitchenOrderAt(staff.branchId);

  return (
    <div className="pos-skin kds-skin flex h-dvh flex-col overflow-hidden">
      <header className="flex h-[58px] flex-none items-stretch border-b border-[var(--color-line)] lg:h-[66px]">
        <div className="flex flex-none items-center gap-2 border-r border-[var(--color-line)] px-4 lg:gap-3 lg:px-6">
          <span className="size-3.5 flex-none bg-[var(--color-accent)]" />
          <span className="display text-[17px] whitespace-nowrap">{t("kds.brand")}</span>
          <span className="kicker hidden truncate sm:inline">{branchDisplayName(staff.branch, locale)}</span>
        </div>

        <div className="flex min-w-0 flex-1 items-center justify-end gap-3 px-4 lg:gap-6 lg:px-6">
          {/*
            ไฟ "สดอยู่" ไม่ถูกซ่อนบนจอแคบเด็ดขาด — มันคือสิ่งเดียวที่บอกครัวว่า
            จอที่กำลังมองอยู่เป็นของสดหรือภาพค้าง ซึ่งสำคัญกว่าชื่อคนกดเสียอีก
          */}
          {/* จอ < sm ซ่อนไฟ LIVE — ปุ่ม pill ของสไตล์ Organic กว้างขึ้น หัวจอ 390px ล้น (audit:screens) · SSE ยังทำงาน */}
          <div className="hidden sm:block">
            <LiveRefresh src="/api/realtime?screen=kds" className="text-[var(--color-accent-700)]" />
          </div>
          {/*
            ปุ่มภาษาบนแถบนี้เริ่มที่ sm — ที่ 390px แถบล้นไปทับชื่อจอ (วัดแล้ว: เวียดนาม
            74px · อังกฤษ 53px) และสิ่งที่ห้ามหายจากแถบนี้คือไฟ "สดอยู่" ไม่ใช่ปุ่มภาษา
            จอแคบยังสลับภาษาได้ที่หน้าล็อกจอเสมอ · ซ่อนที่ <div> ครอบ ไม่ใช่ที่ตัวปุ่ม
            (กฎ specificity ของ .pos-skin)
          */}
          <div className="hidden flex-none sm:block">
            <LocaleSwitcher />
          </div>
          {/* ปุ่มเสียงซ่อนที่ < sm (หัวจอ 390px ล้น — วัดแล้ว) แต่ component ยัง mount อยู่ เสียงจึงยังดังบนจอแคบ */}
          <div className="hidden flex-none sm:block">
            <OrderChime at={kitchenOrderAt} showToggle />
          </div>
          <span className="kicker hidden whitespace-nowrap lg:inline">
            {t(staffRoleKey(staff.role))}
          </span>
          <span className="display hidden truncate text-[15px] sm:inline">{staff.name}</span>

          {/*
            ทางกลับไปหน้าร้าน — จอครัวเคยเป็นจอเดียวที่ไม่มีทางออกนอกจากล็อกจอทิ้ง
            (แถบโมดูลของ POS พาเข้ามาที่นี่ได้ แต่ไม่มีอะไรพากลับ)

            ⚠ ต้องมีเงื่อนไข canAccessScreen เสมอ ห้ามโชว์ให้ทุกตำแหน่ง —
            SCREEN_ROLES.pos ไม่มี KITCHEN แปลว่าพ่อครัวที่กดปุ่มนี้จะถูก proxy
            เด้งไป /pos/login แล้วใส่ PIN ถูกก็ยังเข้าไม่ได้ ซึ่งเป็นอาการเดียวกับ
            ที่คอมเมนต์ใน proxy.ts เตือนไว้เองว่าห้ามให้เกิด
          */}
          {canAccessScreen(staff.role, "pos") && (
            <Link href="/pos" className="btn btn-secondary h-[38px] flex-none whitespace-nowrap">
              {t("nav.pos")}
            </Link>
          )}

          <form action={kdsLogoutAction} className="flex-none">
            <button type="submit" className="btn btn-secondary h-[38px] whitespace-nowrap">
              {t("staff.lockScreen")}
            </button>
          </form>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
    </div>
  );
}
