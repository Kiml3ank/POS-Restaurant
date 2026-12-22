import { BrandLogo } from "@/components/brand-logo";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { getT } from "@/lib/server/locale";

/** โครงของหน้า DemoPay (`/pay` · `/b`) — ธีมเดียวกับทั้งแอป (`.pos-skin` ที่ layout · ผู้ใช้สั่ง 2026-12-22) */
export async function DemoPayShell({ children }: { children: React.ReactNode }) {
  const { t } = await getT();

  return (
    <>
      <header className="flex flex-col gap-3 px-5 pt-5 pb-4">
        <div className="flex items-center justify-between gap-3">
          <BrandLogo className="w-28" />
          <LocaleSwitcher />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="display text-[20px]">DemoPay</span>
          <span className="tag tag-outline">{t("demobank.badge")}</span>
        </div>
      </header>

      <main className="flex flex-1 flex-col gap-4 px-4 pb-8">
        {children}
        <p className="kicker px-2 text-center">{t("demobank.notice")}</p>
      </main>
    </>
  );
}

/** เครื่องหมายถูกของสถานะ "จ่ายแล้ว" — ถ่านทึบเหมือนสถานะสำเร็จอื่นของแอป */
export function PaidMark() {
  return (
    <span
      aria-hidden
      className="grid size-14 place-items-center rounded-full bg-[var(--color-accent)] text-3xl text-white"
    >
      ✓
    </span>
  );
}
