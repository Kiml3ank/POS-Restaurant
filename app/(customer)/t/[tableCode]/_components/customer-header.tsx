import Link from "next/link";

import { branchDisplayName } from "@/lib/branch-name";
import { LocaleSwitcher } from "@/components/locale-switcher";
import type { Currency } from "@/lib/generated/prisma/enums";
import { formatMoney } from "@/lib/money";
import { getT } from "@/lib/server/locale";

/**
 * แถบหัวของหน้าจอลูกค้า — Server Component (บทที่ 6: ดัน client component
 * ให้เหลือเฉพาะจุดที่ต้อง interactive จริง ๆ) · ส่วนเดียวที่เป็น client คือ
 * ปุ่มสลับภาษา ซึ่งต้องอยู่บนทุกหน้าของลูกค้า เพราะลูกค้าถือมือถือของตัวเอง
 * และเลือกภาษาเองได้โดยไม่กระทบเครื่องพนักงาน (ภาษาอยู่ใน cookie ของเครื่อง)
 */
export async function CustomerHeader({
  tableName,
  branch,
  backHref,
  cart,
  currency,
  overlay = false,
}: {
  /** หน้าจาน: หัวลอยทับรูป (ปุ่มกลมแบบกระจก ไม่มีแถบขาว) ให้จานได้พื้นที่ด้านบนทั้งหมด — แบบคลิปตัวอย่าง (2026-12-21) */
  overlay?: boolean;
  tableName: string;
  /** ชื่อร้านเลือกตามภาษาของเครื่องลูกค้าใน component นี้ (`branchDisplayName`) */
  branch: { name: string; translations?: unknown };
  backHref?: string;
  cart?: { href: string; itemCount: number; subtotal: number };
  /** สกุลเงินของสาขา — บังคับส่งเสมอ ห้ามเดาเป็นบาท (ดู lib/money.ts) */
  currency: Currency;
}) {
  const { t, locale } = await getT();

  if (overlay) {
    return (
      <header
        style={{ viewTransitionName: "customer-header" }}
        className="dish-overlay-header pointer-events-none fixed inset-x-0 top-0 z-20 isolate mx-auto flex max-w-md items-center gap-2 px-4 pt-[max(12px,env(safe-area-inset-top))]"
      >
        {backHref ? (
          <Link
            href={backHref}
            transitionTypes={["nav-back"]}
            aria-label={t("common.back")}
            className="pointer-events-auto flex size-10 shrink-0 items-center justify-center rounded-full bg-white/85 text-xl leading-none shadow-[0_4px_14px_rgba(0,0,0,0.12)] backdrop-blur"
          >
            ‹
          </Link>
        ) : null}
        <span className="pointer-events-auto mx-auto truncate rounded-full bg-white/85 px-3 py-1.5 text-sm font-semibold shadow-[0_4px_14px_rgba(0,0,0,0.12)] backdrop-blur">
          {t("salePoint.tableNamed", { name: tableName })}
        </span>
        <LocaleSwitcher className="pointer-events-auto shrink-0 rounded-full bg-white/85 px-1 py-1 text-neutral-700 shadow-[0_4px_14px_rgba(0,0,0,0.12)] backdrop-blur" />
      </header>
    );
  }

  return (
    <header style={{ viewTransitionName: "customer-header" }} className="sticky top-0 z-10 flex items-center gap-3 border-b border-neutral-200 bg-white/95 px-4 py-3 backdrop-blur">
      {backHref ? (
        <Link
          href={backHref}
          transitionTypes={["nav-back"]}
          aria-label={t("common.back")}
          className="flex size-9 shrink-0 items-center justify-center rounded-full border border-neutral-300 text-lg leading-none"
        >
          ‹
        </Link>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-xs text-neutral-500">{branchDisplayName(branch, locale)}</span>
        <span className="truncate font-semibold">{t("salePoint.tableNamed", { name: tableName })}</span>
      </div>

      <LocaleSwitcher className="shrink-0 text-neutral-700" />

      {cart && cart.itemCount > 0 ? (
        <Link
          href={cart.href}
          transitionTypes={["nav-forward"]}
          className="shrink-0 rounded-full bg-neutral-900 px-4 py-2 text-sm font-medium whitespace-nowrap text-white"
        >
          {t("customer.header.cart", {
            count: cart.itemCount,
            total: formatMoney(cart.subtotal, currency),
          })}
        </Link>
      ) : null}
    </header>
  );
}
