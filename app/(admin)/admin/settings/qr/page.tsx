import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { canAccessScreen, canEditSettings } from "@/lib/rbac";
import { getT } from "@/lib/server/locale";
import { buildQrCards } from "@/lib/server/table-qr";
import { getCurrentStaff } from "@/lib/server/staff-session";

import { PrintSheetButton } from "./print-button";

/**
 * แผ่น QR ของโต๊ะสำหรับพิมพ์ตั้งบนโต๊ะ (A4 · 2 คอลัมน์)
 *
 * สิทธิ์เดียวกับแผงจัดการจุดขายในหน้าตั้งค่า — คนที่ออก QR ใหม่ได้คือคนที่พิมพ์แผ่นใหม่ได้
 * `?table=<id>` = พิมพ์ใบเดียว (หลังกด "ออก QR ใหม่" ให้โต๊ะนั้น)
 *
 * ── โดเมนใน QR ────────────────────────────────────────────────────────────
 * ใช้ `APP_ORIGIN` ถ้าตั้งไว้ (โดเมนจริงของร้าน / IP ในวง LAN ตอนสาธิต) ไม่งั้นใช้โดเมนที่
 * request นี้เข้ามา · header ปลอมได้ แต่ผลกระทบมีแค่แผ่นที่คนพิมพ์เองเห็นอยู่ตรงหน้า
 * — **ตอนสาธิตบนเครื่องตัวเอง `localhost` สแกนจากมือถือไม่ได้** ต้องตั้ง `APP_ORIGIN` เป็น IP ของเครื่อง
 */
export default async function TableQrSheetPage({
  searchParams,
}: {
  searchParams: Promise<{ table?: string }>;
}) {
  const { t } = await getT();
  const staff = await getCurrentStaff("admin");

  if (!staff || !canAccessScreen(staff.role, "admin")) {
    redirect("/admin/login");
  }

  if (!canEditSettings(staff.role)) {
    redirect("/admin/menu");
  }

  const origin = process.env.APP_ORIGIN || (await requestOrigin());
  const { table } = await searchParams;
  const cards = await buildQrCards(staff.branchId, origin, table ?? null);

  return (
    <main className="min-h-0 flex-1 overflow-auto p-4 lg:p-6">
      <div data-print-hide className="mx-auto mb-5 flex max-w-[840px] flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <span className="display text-[22px]">{t("admin.qr.title")}</span>
          <span className="font-mono text-[13px] text-[var(--color-neutral-700)]">{origin}</span>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/admin/settings" className="btn btn-ghost h-10 text-[14px]">
            {t("common.back")}
          </Link>
          {cards.length > 0 ? <PrintSheetButton label={t("admin.qr.print")} /> : null}
        </div>
      </div>

      {cards.length === 0 ? (
        <p className="panel mx-auto max-w-[840px] p-6">{t("admin.qr.empty")}</p>
      ) : (
        <div className="qr-sheet mx-auto grid max-w-[840px] grid-cols-1 gap-4 sm:grid-cols-2">
          {cards.map((card) => (
            <section
              key={card.id}
              className="qr-card flex flex-col items-center gap-3 border-2 border-[var(--color-text)] bg-white p-6 text-center text-black"
            >
              <span className="kicker">{staff.branch.name}</span>
              <span className="display text-[34px] leading-none">{card.name}</span>
              {/* SVG สร้างเองบน server จากรหัสของเรา (qrcode) — ไม่มีข้อความจากผู้ใช้อยู่ข้างใน */}
              <div
                className="w-full max-w-[240px] [&>svg]:h-auto [&>svg]:w-full"
                dangerouslySetInnerHTML={{ __html: card.svg }}
              />
              <span className="display text-[17px]">{t("admin.qr.scan")}</span>
              {/* ตัวหนังสือสำรองเวลากล้องสแกนไม่ติด — พิมพ์ตามด้วยมือได้ (รหัสตัด 0/O 1/l ออกแล้ว) */}
              {/* ไม่ใช้ .kicker — มันแปลงเป็นตัวพิมพ์ใหญ่ แต่รหัสโต๊ะเป็นตัวเล็ก พิมพ์ตามแล้วจะผิด */}
              <span className="break-all font-mono text-[13px] text-[var(--color-neutral-700)]">{card.url}</span>
            </section>
          ))}
        </div>
      )}
    </main>
  );
}

async function requestOrigin(): Promise<string> {
  const store = await headers();
  const host = store.get("x-forwarded-host") ?? store.get("host") ?? "localhost:3000";
  const proto = store.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}
