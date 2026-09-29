import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { canAccessScreen, canEditSettings } from "@/lib/rbac";
import { getT } from "@/lib/server/locale";
import { getCurrentStaff } from "@/lib/server/staff-session";

/**
 * โครงร่วมของหน้าตั้งค่า (2026-09-28 · ผู้ใช้ขอแยกจากหน้ายาวหน้าเดียวเป็น "รายการหัวข้อ → กดเข้าไปตั้ง")
 *
 * `/admin/settings` = รายการหัวข้อ · แต่ละหัวข้อเป็นหน้าย่อยของตัวเอง ทุกหน้าต้องผ่านด่านเดียวกัน
 * จึงรวมไว้ที่นี่ ไม่ก๊อปด่านสิทธิ์ไปสี่ที่ (Server Action ยังตรวจสิทธิ์เองอีกชั้นเสมอ)
 */
export async function loadSettingsStaff() {
  const { t, tc } = await getT();
  const staff = await getCurrentStaff("admin");

  if (!staff || !canAccessScreen(staff.role, "admin")) {
    redirect("/admin/login");
  }

  return { staff, t, tc, allowed: canEditSettings(staff.role) };
}

/** หัวของหน้าย่อย — ปุ่มกลับไปรายการหัวข้ออยู่ซ้ายสุดเสมอ (จอแคบก็ต้องเห็น) */
export function SettingsHeader({
  title,
  backLabel,
  backHref = "/admin/settings",
  aside,
}: {
  title: string;
  backLabel?: string;
  backHref?: string;
  aside?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-line)] px-4 py-3 lg:px-6">
      <div className="flex min-w-0 items-center gap-2">
        {backLabel ? (
          <Link
            href={backHref}
            aria-label={backLabel}
            className="flex h-10 w-10 flex-none items-center justify-center rounded-full border border-[var(--color-line)] bg-[var(--color-bg)] text-[18px]"
          >
            ←
          </Link>
        ) : null}
        <span className="display truncate text-[19px]">{title}</span>
      </div>
      {aside}
    </header>
  );
}

export function SettingsDenied({ title, heading, detail }: { title: string; heading: string; detail: string }) {
  return (
    <main className="flex min-h-0 flex-1 flex-col">
      <SettingsHeader title={title} />
      <div className="min-h-0 flex-1 overflow-auto p-4 lg:p-6">
        <div className="panel mx-auto mt-8 flex max-w-[520px] flex-col gap-2 p-6">
          <span className="display text-[20px]">{heading}</span>
          <p className="text-[var(--color-neutral-700)]">{detail}</p>
        </div>
      </div>
    </main>
  );
}

/** แถวที่กดเปิดดู/แก้ได้ในหน้ารายการ (สถานีครัว · จุดขาย) — ปิดไว้ก่อน เห็นแค่ชื่อกับสถานะ */
export function EditableRow({ title, meta, children }: { title: ReactNode; meta?: ReactNode; children: ReactNode }) {
  return (
    <details className="group border-b border-[var(--color-line)] last:border-b-0">
      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 py-3 [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 flex-wrap items-baseline gap-2">{title}</span>
        <span className="flex flex-wrap items-center gap-2">
          {meta}
          <span aria-hidden className="text-[var(--color-neutral-700)] transition-transform group-open:rotate-90">
            ›
          </span>
        </span>
      </summary>
      <div className="flex flex-col gap-3 pb-4">{children}</div>
    </details>
  );
}
