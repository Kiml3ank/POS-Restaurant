"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { useT } from "@/components/i18n-provider";
import type { StaffRole } from "@/lib/generated/prisma/enums";
import type { MessageKey } from "@/lib/i18n/vi";
import { canAccessScreen, staffRoleKey, usesWaiterScreen, type StaffScreen } from "@/lib/rbac";

/**
 * แถบโมดูลด้านซ้ายของเครื่องพนักงาน (ตาม design "Cafe POS")
 *
 * เป็น client component เพราะต้องรู้ว่าตอนนี้อยู่หน้าไหนเพื่อไฮไลต์ (usePathname)
 * — ข้อมูลที่ต้องใช้มีแค่ตำแหน่งของพนักงาน จึงรับมาเป็น prop ไม่ต้องแตะ DB
 *
 * **กฎของแถบนี้: กดไม่ได้ = ไม่ต้องอยู่บนแถบ** — มีเฉพาะโมดูลที่มีหน้าให้ไปแล้ว
 * ฟีเจอร์ใหม่เพิ่มแถวเมื่อมีหน้าจริงเท่านั้น ไม่ใส่แถวรอไว้พร้อมเลขบท
 * (เดิมเคยโชว์เป็น "แผนที่ของระบบ" ที่มีแถวจางของที่ยังไม่ทำ — คนใช้งานจริงเห็นเป็น
 * รายการของที่กดไม่ได้ ซึ่งกินพื้นที่และสอนให้คนเลิกมองแถบนี้)
 *
 * การคิดเงินไม่มีแถวของตัวเองเพราะบิลผูกกับจุดขายเสมอ ต้องเลือกโต๊ะจากผังก่อน
 */
type Module = {
  /** คีย์ข้อความ — ตัวคำอยู่ในพจนานุกรม (แถบนี้เปลี่ยนภาษาตามปุ่มได้) · ใช้เป็น React key ด้วย */
  label: MessageKey;
  href: string;
  /** true เมื่อ pathname ปัจจุบันถือว่าอยู่ในโมดูลนี้ */
  isCurrent?: (pathname: string) => boolean;
  /**
   * หน้าจอที่โมดูลนี้พาไป — ใส่เมื่อมันอยู่คนละ route group แล้วมี RBAC ของตัวเอง
   *
   * ตำแหน่งที่เข้าไม่ได้จะเห็นเป็นข้อความจาง "ไม่มีสิทธิ์" ไม่ใช่ลิงก์
   * — แคชเชียร์ที่กด "จอครัว" แล้วไปเจอหน้าใส่ PIN ที่ตัวเองใส่เท่าไหร่ก็ไม่ผ่าน
   * คือประสบการณ์ที่แย่กว่าการไม่มีปุ่มให้กดตั้งแต่แรก
   */
  screen?: StaffScreen;
  /** แสดงให้พนักงานเสิร์ฟด้วย (`usesWaiterScreen`) — พนักงานเสิร์ฟเห็นเฉพาะโมดูลที่ติดธงนี้ (2026-11-07) */
  forWaiter?: boolean;
  /** ป้ายสั้นใต้ไอคอน — แถบแคบ (lg–xl · แท็บเล็ตแนวนอน) และแถบล่างจอแคบ ไม่มีที่ให้ป้ายเต็ม */
  short: MessageKey;
  icon: ModuleIconName;
};

/**
 * ไอคอนโมดูล — วาดเองเป็น SVG เส้น 1.75 ชุดเดียวกัน (2026-11-10 · แถบแคบของแท็บเล็ต)
 * ระบบยังไม่มี icon set และไม่ควรเพิ่ม dependency ทั้งตัวเพื่อห้าไอคอน · ห้ามใช้อีโมจิ/ตัวอักษรแทนไอคอน
 * สีตาม `currentColor` (ขาวตอนเลือกอยู่ · ถ่านตอนปกติ)
 */
type ModuleIconName = "tables" | "serve" | "kds" | "menu" | "reports";

const ICON_PATHS: Record<ModuleIconName, string[]> = {
  // โต๊ะมองจากบน + เก้าอี้สี่ด้าน
  tables: ["M7 7h10v10H7z", "M9.5 3.5h5", "M9.5 20.5h5", "M3.5 9.5v5", "M20.5 9.5v5"],
  // ฝาครอบจาน (cloche) บนถาด
  serve: ["M4.5 16.5a7.5 7.5 0 0 1 15 0", "M12 9V7.5", "M10.5 7.5h3", "M3 16.5h18", "M5 20h14"],
  // จอครัว: หน้าจอ + ขา + แถวตั๋ว
  kds: ["M3.5 4.5h17v11h-17z", "M12 15.5v4", "M8 19.5h8", "M7 8.5h6", "M7 11.5h10"],
  // เล่มเมนู
  menu: ["M6 3.5h12v17H6z", "M9 8h6", "M9 11.5h6", "M9 15h3.5"],
  // กราฟแท่ง
  reports: ["M4 20h16", "M7.5 16.5v-4", "M12 16.5v-9", "M16.5 16.5v-6"],
};

function ModuleIcon({ name }: { name: ModuleIconName }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      className="size-6 flex-none"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {ICON_PATHS[name].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

const MODULES: Module[] = [
  {
    label: "pos.module.tables",
    short: "pos.module.tablesShort",
    icon: "tables",
    href: "/pos",
    /**
     * `/pos/counter` (ซื้อกลับ) นับเป็นโมดูลเดียวกับผังโต๊ะโดยตั้งใจ
     *
     * สำหรับพนักงานมันคืองานเดียวกัน ("รับออร์เดอร์") แค่คนละช่องทาง —
     * ทางเข้าจริงของซื้อกลับคือแถบคิวบนหน้า `/pos` ไม่ใช่รายการในแถบข้าง
     */
    isCurrent: (pathname) =>
      pathname === "/pos" || pathname.startsWith("/pos/table") || pathname.startsWith("/pos/counter"),
    forWaiter: true,
  },
  {
    // จอพนักงานเสิร์ฟ — ของที่ครัวทำเสร็จรอยกไปโต๊ะ (หน้าแรกของพนักงานเสิร์ฟ · `posHomePath()`)
    label: "pos.module.serve",
    short: "pos.module.serveShort",
    icon: "serve",
    href: "/pos/serve",
    isCurrent: (pathname) => pathname.startsWith("/pos/serve"),
    forWaiter: true,
  },
  {
    label: "pos.module.kds",
    short: "pos.module.kdsShort",
    icon: "kds",
    href: "/kds",
    isCurrent: (pathname) => pathname.startsWith("/kds"),
    screen: "kds",
  },
  {
    label: "pos.module.menu",
    short: "pos.module.menuShort",
    icon: "menu",
    href: "/admin/menu",
    isCurrent: (pathname) => pathname.startsWith("/admin"),
    screen: "admin",
  },
  {
    label: "pos.module.reports",
    short: "pos.module.reportsShort",
    icon: "reports",
    href: "/pos/shift",
    isCurrent: (pathname) => pathname.startsWith("/pos/shift"),
    screen: "pos",
  },
];

/**
 * ตัวเลขบนโมดูล (2026-12-21) — ตอนนี้มีตัวเดียว: จำนวนชิ้นพร้อมเสิร์ฟทั้งร้านบน "พร้อมเสิร์ฟ"
 * ตัวเลขมาจาก layout (`countReadyItems`) ซึ่งวาดใหม่ทุก refresh ของ `<LiveRefresh>` อยู่แล้ว · 0 = ไม่แสดง
 * `tone="inverse"` = แถวที่เลือกอยู่ (พื้นถ่าน) → ป้ายพื้นขาว ไม่งั้นป้ายถ่านจมหายในพื้นถ่าน
 */
function ModuleCount({ count, label, className = "" }: { count: number; label: string; className?: string }) {
  if (count <= 0) return null;

  return (
    <span className={`nav-count ${className}`} aria-label={label}>
      {count > 99 ? "99+" : count}
    </span>
  );
}

export function PosSidebar({ role, readyCount }: { role: StaffRole; readyCount: number }) {
  const { t } = useT();
  const countFor = (module: Module) => (module.icon === "serve" ? readyCount : 0);
  const pathname = usePathname();

  const isAllowed = (module: Module) =>
    module.screen ? canAccessScreen(role, module.screen) : true;

  // พนักงานเสิร์ฟ: เฉพาะ "พร้อมเสิร์ฟ" + "ผังโต๊ะ/รับออร์เดอร์" — ไม่มีแถวจาง ๆ ของสิ่งที่ไม่ใช่งานของเขา
  const modules = usesWaiterScreen(role) ? MODULES.filter((module) => module.forWaiter) : MODULES;

  /**
   * บนจอแคบแสดงเฉพาะโมดูลที่ตำแหน่งนี้ "กดได้จริง" เท่านั้น
   *
   * บนจอกว้างแถวที่เข้าไม่ได้ยังโชว์จางพร้อมบอกว่าไม่มีสิทธิ์ แต่บนจอแคบพื้นที่แนวนอน
   * มีจำกัดจนต้องเลือกอย่างเดียว — เลือก "ปุ่มที่กดแล้วไปไหนได้" ทิ้งของที่กดไม่ได้
   * เพราะแถบล่างที่เต็มไปด้วยของกดไม่ได้คือแถบที่คนเลิกมองภายในวันเดียว
   */
  const barModules = modules.filter(isAllowed);

  return (
    <>
      {/* ── จอกว้าง: แถบซ้ายเต็มรูป ─────────────────────────────────────── */}
      <nav
        data-print-hide
        aria-label={t("pos.module.aria")}
        className="hidden w-[92px] flex-none flex-col gap-1 overflow-auto border-r border-[var(--color-line)] bg-[var(--color-bg)] p-2 lg:flex xl:w-[268px] xl:p-3"
      >
        {/*
          lg–xl (1024–1279 · iPad แนวนอน 1180) = แถบแคบ 92px ไอคอน + ป้ายสั้น — คืนที่ให้ตะกร้าปักขวาได้
          (ผู้ใช้เลือก 2026-11-10 · เดิมแถบ 268px กินที่จนตะกร้าต้องยุบไปเป็นแถบล่าง) · xl ขึ้นไปหน้าตาเดิม
          ต้องกว้างเท่ากับโลโก้บนหัวจอใน app/(pos)/layout.tsx
        */}
        {modules.map((module) => {
          const current = module.isCurrent?.(pathname) ?? false;
          // ตำแหน่งนี้เข้าไม่ได้ → แสดงจางพร้อมบอกเหตุผล
          const allowed = isAllowed(module);

          return (
            <div key={module.label}>
              {allowed ? (
                <Link
                  href={module.href}
                  aria-current={current ? "page" : undefined}
                  title={t(module.label)}
                  className={`flex min-h-[68px] w-full flex-col items-center justify-center gap-1 rounded-[var(--radius-md)] px-1 transition-colors xl:min-h-12 xl:flex-row xl:justify-start xl:gap-3 xl:rounded-full xl:px-5 ${
                    current
                      ? "bg-[var(--color-accent)] text-white"
                      : "hover:bg-[var(--color-accent-100)]"
                  }`}
                >
                  {/* ไอคอนแสดงทุกขนาดจอ (2026-12-21 · ผู้ใช้ขอ — เดิมแถบเต็ม xl มีแต่ตัวหนังสือ)
                      ตัวเลขมุมไอคอนเฉพาะแถบแคบ · แถบเต็มตัวเลขอยู่ท้ายแถว · ซ่อนที่ <span> ครอบ (.nav-count ชนะ utility) */}
                  <span className="relative">
                    <ModuleIcon name={module.icon} />
                    <span className="xl:hidden">
                      <ModuleCount
                        count={countFor(module)}
                        label={t("pos.module.readyCount", { count: countFor(module) })}
                        className="nav-count-corner"
                      />
                    </span>
                  </span>
                  <span className="display text-center text-[12px] leading-tight xl:hidden">{t(module.short)}</span>
                  <span className="display hidden text-[15px] xl:inline">{t(module.label)}</span>
                  <span className="ml-auto hidden xl:inline-flex">
                    <ModuleCount count={countFor(module)} label={t("pos.module.readyCount", { count: countFor(module) })} />
                  </span>
                </Link>
              ) : (
                <div
                  title={`${t(module.label)} · ${t("pos.module.noAccess")}`}
                  className="flex min-h-[68px] w-full flex-col items-center justify-center gap-1 px-1 opacity-40 xl:min-h-12 xl:flex-row xl:justify-start xl:gap-3 xl:px-5"
                >
                  <ModuleIcon name={module.icon} />
                  <span className="display text-center text-[12px] leading-tight xl:hidden">{t(module.short)}</span>
                  <span className="display hidden text-[15px] xl:inline">{t(module.label)}</span>
                  <span className="kicker ml-auto hidden whitespace-nowrap xl:inline">{t("pos.module.noAccess")}</span>
                </div>
              )}
            </div>
          );
        })}

        {/* ตำแหน่งงานอยู่บนแถบเต็มเท่านั้น — แถบแคบ 92px ใส่ไม่พอ (ชื่อคนอยู่บนหัวจอแล้ว) */}
        <div className="mt-auto hidden flex-col gap-1 border-t border-[var(--color-line)] p-4 xl:flex">
          <span className="kicker">{t("pos.module.role")}</span>
          <span className="display text-[14px]">{t(staffRoleKey(role))}</span>
        </div>
      </nav>

      {/* ── จอแคบ: แถบล่าง ────────────────────────────────────────────────
          อยู่ล่างไม่ใช่บน เพราะนิ้วโป้งเอื้อมถึงขอบล่างของจอได้โดยไม่ต้องขยับมือ
          ที่จับเครื่อง — กฎเดียวกับแอปมือถือทุกตัว และสำคัญกว่าปกติที่นี่เพราะ
          พนักงานถือเครื่องมือเดียวขณะอีกมือถือจานอยู่

          `ink-row` ให้เส้นคั่น 2px ระหว่างปุ่มเหมือนกริดของ design เดิม */}
      {/*
        ⚠ ห้ามใส่คลาส `ink-row` ตรงนี้แล้วหวังให้ `lg:hidden` ซ่อนมันได้
        `.pos-skin .ink-row` ประกาศ `display:flex` ด้วย specificity สองคลาส (0-2-0)
        ส่วน `lg:hidden` ของ Tailwind เป็นคลาสเดียว (0-1-0) — ของเราแพ้ แถบล่าง
        จะโผล่บนจอกว้างเป็นแถบแดงตั้งข้าง ๆ แถบซ้าย โดยที่ tsc/build ไม่ฟ้องอะไรเลย
        (กับดักเดียวกับ `.pos-skin *{border-radius:0}` ใน CLAUDE.md หัวข้อ 4)

        จึงเขียนหน้าตาของ ink-row ด้วย utility ตรง ๆ แทน: พื้นหมึก + gap 2px
        แล้วให้ลูกทับด้วยพื้นของตัวเอง = ได้เส้นคั่น 2px เหมือนกันเป๊ะ
      */}
      <nav
        data-print-hide
        aria-label={t("pos.module.aria")}
        className="flex flex-none gap-1 border-t border-[var(--color-line)] bg-[var(--color-bg)] p-2 lg:hidden"
      >
        {barModules.map((module) => {
          const current = module.isCurrent?.(pathname) ?? false;

          return (
            <Link
              key={module.label}
              href={module.href}
              aria-current={current ? "page" : undefined}
              // min-h 56px = เป้าสัมผัสที่กดได้ด้วยนิ้วโป้งโดยไม่ต้องเล็ง
              title={t(module.label)}
              className={`flex min-h-[56px] flex-1 flex-col items-center justify-center gap-0.5 rounded-[var(--radius-md)] px-2 transition-colors ${
                current ? "is-active" : "hover:bg-[var(--color-neutral-200)]"
              }`}
            >
              <span className="relative">
                <ModuleIcon name={module.icon} />
                <ModuleCount
                  count={countFor(module)}
                  label={t("pos.module.readyCount", { count: countFor(module) })}
                  className="nav-count-corner"
                />
              </span>
              <span className="display text-center text-[12px] leading-tight">{t(module.short)}</span>
            </Link>
          );
        })}
      </nav>
    </>
  );
}
