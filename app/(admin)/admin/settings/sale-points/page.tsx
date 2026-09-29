import Link from "next/link";
import { redirect } from "next/navigation";

import { salePointKey } from "@/lib/sale-point";
import { getSettings } from "@/lib/server/settings";

import { DeleteTableForm, RotateQrForm, TableForm } from "../_components/settings-forms";
import { EditableRow, loadSettingsStaff, SettingsDenied, SettingsHeader } from "../_components/settings-frame";

/**
 * จุดขาย — โต๊ะนั่ง / เคาน์เตอร์ซื้อกลับ / ช่องไรเดอร์ อยู่ในตารางเดียวกัน (SalePoint)
 * ต่างกันที่ `kind` ซึ่งตัดสินสี่ข้อพร้อมกัน ดู lib/sale-point.ts · เจ้าของร้าน/ผู้จัดการ
 *
 * แต่ละจุดขายพับไว้ เห็นแค่ชื่อ/ประเภท/สถานะ — กดแล้วจึงเห็นฟอร์มแก้ + ปุ่มพิมพ์/ออก QR ใหม่/ลบ
 */
export default async function SalePointSettingsPage() {
  const { staff, t, tc, allowed } = await loadSettingsStaff();

  if (!allowed) {
    return (
      <SettingsDenied
        title={t("admin.settings.tablesTitle")}
        heading={t("common.cantViewPage")}
        detail={t("admin.settings.deniedDetail")}
      />
    );
  }

  const settings = await getSettings(staff.branchId);

  if (!settings) {
    redirect("/admin/menu");
  }

  const { tables } = settings;

  return (
    <main className="flex min-h-0 flex-1 flex-col">
      <SettingsHeader
        title={t("admin.settings.tablesTitle")}
        backLabel={t("common.back")}
        aside={
          <Link href="/admin/settings/qr" className="btn btn-secondary h-10 text-[14px]">
            {t("admin.qr.printAll")}
          </Link>
        }
      />

      <div className="min-h-0 flex-1 overflow-auto p-4 lg:p-6">
        <div className="mx-auto flex w-full max-w-[720px] flex-col gap-4">
          <span className="kicker px-1">{t("admin.settings.tablesNote")}</span>

          <ul className="panel flex flex-col px-5 py-1">
            {tables.map((table) => (
              <li key={table.id}>
                <EditableRow
                  title={
                    <>
                      <span className="display text-[15px]">{table.name}</span>
                      <span className="kicker">
                        {t(salePointKey(table.kind))}
                        {table.kind === "DINE_IN" ? ` · ${tc("pos.card.seats", table.seats)}` : ""}
                      </span>
                    </>
                  }
                  meta={
                    <>
                      {/*
                        พิมพ์ใบเดียว (หลังออก QR ใหม่ / QR หาย) — อยู่บนแถวเลย ไม่ต้องกางก่อน (ผู้ใช้หาไม่เจอตอนพับไว้ 2026-09-28)
                        · ลิงก์ใน <summary> กดแล้วไปหน้าพิมพ์ ไม่กางแถว
                      */}
                      {table.kind === "DINE_IN" ? (
                        <Link href={`/admin/settings/qr?table=${table.id}`} className="btn btn-secondary h-9 text-[13px]">
                          {t("admin.qr.printOne")}
                        </Link>
                      ) : null}
                      {table.hasOpenSession ? <span className="tag">{t("admin.settings.openBill")}</span> : null}
                      <span className={table.isActive ? "tag tag-neutral" : "tag"}>
                        {t(table.isActive ? "common.active" : "common.disabled")}
                      </span>
                    </>
                  }
                >
                  {/*
                    โชว์รหัส QR เป็นตัวหนังสือด้วย ไม่ใช่แค่รูป — พนักงานต้องพิมพ์ตามด้วยมือได้
                    เวลากล้องสแกนไม่ติด (เหตุผลเดียวกับที่ตัวอักษรของรหัสตัด 0/O และ 1/l ออก)
                    · ห้ามใช้ `.kicker` (แปลงเป็นตัวพิมพ์ใหญ่ รหัสโต๊ะเป็นตัวเล็ก)
                  */}
                  {table.kind === "DINE_IN" ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <code className="text-[13px] text-[var(--color-neutral-700)]">/t/{table.tableCode}</code>
                      <RotateQrForm tableId={table.id} tableName={table.name} />
                    </div>
                  ) : null}

                  <TableForm
                    table={{
                      id: table.id,
                      name: table.name,
                      seats: table.seats,
                      sortOrder: table.sortOrder,
                      kind: table.kind,
                      isActive: table.isActive,
                      locked: !table.deletable,
                    }}
                  />

                  {table.deletable ? (
                    <DeleteTableForm tableId={table.id} />
                  ) : (
                    <span className="kicker">{t("admin.settings.hasHistory")}</span>
                  )}
                </EditableRow>
              </li>
            ))}
          </ul>

          <details className="panel group px-5 py-1">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 py-3 [&::-webkit-details-marker]:hidden">
              <span className="display text-[15px]">+ {t("admin.settings.addTable")}</span>
              <span aria-hidden className="text-[var(--color-neutral-700)] transition-transform group-open:rotate-90">
                ›
              </span>
            </summary>
            <div className="pb-4">
              <TableForm />
            </div>
          </details>
        </div>
      </div>
    </main>
  );
}
