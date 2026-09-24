"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { useT } from "@/components/i18n-provider";
import type { StaffRole } from "@/lib/generated/prisma/enums";
import type { MessageKey } from "@/lib/i18n/vi";
import { canAccessScreen, staffRoleKey, type StaffScreen } from "@/lib/rbac";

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
};

const MODULES: Module[] = [
  {
    label: "pos.module.tables",
    href: "/pos",
    /**
     * `/pos/counter` (ซื้อกลับ) นับเป็นโมดูลเดียวกับผังโต๊ะโดยตั้งใจ
     *
     * สำหรับพนักงานมันคืองานเดียวกัน ("รับออร์เดอร์") แค่คนละช่องทาง —
     * ทางเข้าจริงของซื้อกลับคือแถบคิวบนหน้า `/pos` ไม่ใช่รายการในแถบข้าง
     */
    isCurrent: (pathname) =>
      pathname === "/pos" || pathname.startsWith("/pos/table") || pathname.startsWith("/pos/counter"),
  },
  {
    label: "pos.module.kds",
    href: "/kds",
    isCurrent: (pathname) => pathname.startsWith("/kds"),
    screen: "kds",
  },
  {
    label: "pos.module.menu",
    href: "/admin/menu",
    isCurrent: (pathname) => pathname.startsWith("/admin"),
    screen: "admin",
  },
  {
    label: "pos.module.reports",
    href: "/pos/shift",
    isCurrent: (pathname) => pathname.startsWith("/pos/shift"),
    screen: "pos",
  },
];

export function PosSidebar({ role }: { role: StaffRole }) {
  const { t } = useT();
  const pathname = usePathname();

  const isAllowed = (module: Module) =>
    module.screen ? canAccessScreen(role, module.screen) : true;

  /**
   * บนจอแคบแสดงเฉพาะโมดูลที่ตำแหน่งนี้ "กดได้จริง" เท่านั้น
   *
   * บนจอกว้างแถวที่เข้าไม่ได้ยังโชว์จางพร้อมบอกว่าไม่มีสิทธิ์ แต่บนจอแคบพื้นที่แนวนอน
   * มีจำกัดจนต้องเลือกอย่างเดียว — เลือก "ปุ่มที่กดแล้วไปไหนได้" ทิ้งของที่กดไม่ได้
   * เพราะแถบล่างที่เต็มไปด้วยของกดไม่ได้คือแถบที่คนเลิกมองภายในวันเดียว
   */
  const barModules = MODULES.filter(isAllowed);

  return (
    <>
      {/* ── จอกว้าง: แถบซ้ายเต็มรูป ─────────────────────────────────────── */}
      <nav
        data-print-hide
        className="hidden w-[268px] flex-none flex-col overflow-auto border-r-2 border-[var(--color-text)] bg-[var(--color-neutral-100)] lg:flex"
      >
        {MODULES.map((module) => {
          const current = module.isCurrent?.(pathname) ?? false;
          // ตำแหน่งนี้เข้าไม่ได้ → แสดงจางพร้อมบอกเหตุผล
          const allowed = isAllowed(module);

          return (
            <div key={module.label} className="border-b-2 border-[var(--color-text)]">
              {allowed ? (
                <Link
                  href={module.href}
                  aria-current={current ? "page" : undefined}
                  className={`flex w-full items-baseline gap-3 px-4 py-3.5 transition-colors ${
                    current
                      ? "bg-[var(--color-accent)] text-white"
                      : "hover:bg-[var(--color-accent-100)]"
                  }`}
                >
                  <span className="display text-[15px]">{t(module.label)}</span>
                </Link>
              ) : (
                <div className="flex w-full items-baseline gap-3 px-4 py-3.5 opacity-40">
                  <span className="display text-[15px]">{t(module.label)}</span>
                  <span className="kicker ml-auto whitespace-nowrap">{t("pos.module.noAccess")}</span>
                </div>
              )}
            </div>
          );
        })}

        <div className="mt-auto flex flex-col gap-1 border-t-2 border-[var(--color-text)] p-4">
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
        className="flex flex-none gap-[2px] border-t-2 border-[var(--color-text)] bg-[var(--color-text)] lg:hidden"
      >
        {barModules.map((module) => {
          const current = module.isCurrent?.(pathname) ?? false;

          return (
            <Link
              key={module.label}
              href={module.href}
              aria-current={current ? "page" : undefined}
              // min-h 56px = เป้าสัมผัสที่กดได้ด้วยนิ้วโป้งโดยไม่ต้องเล็ง
              className={`flex min-h-[56px] flex-1 flex-col items-center justify-center gap-0.5 px-2 transition-colors ${
                current ? "is-active" : "bg-[var(--color-neutral-100)]"
              }`}
            >
              <span className="display text-center text-[13px] leading-tight">
                {t(module.label)}
              </span>
            </Link>
          );
        })}
      </nav>
    </>
  );
}
