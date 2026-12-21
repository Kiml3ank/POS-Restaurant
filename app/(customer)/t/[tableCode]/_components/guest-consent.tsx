import { getT } from "@/lib/server/locale";

import { acceptGuestAction, declineGuestAction, forgetGuestAction } from "../actions";

/**
 * ขอความยินยอมให้จำเครื่อง (ขั้นที่ 4 · opt-in) — แสดงเมื่อเชนนี้ยังไม่เคยถาม
 *
 * อยู่ในเนื้อหาที่เลื่อนได้ ไม่ลอย/ไม่ fixed — ห้ามบังปุ่มตะกร้าด้านล่าง และห้ามขวางการสั่ง
 * (ไม่กดอะไร = ไม่ยินยอม · สั่งได้ตามปกติ) · ปุ่มเป็น `<form>` ธรรมดา กดได้ก่อน JS โหลด
 */
export async function GuestConsentBanner({ tableCode }: { tableCode: string }) {
  const { t } = await getT();

  return (
    // แถบบาง (2026-12-21 · รีวิวมือถือ: การ์ดเดิมกิน ~40% ของจอแรก) — คำอธิบายเต็มพับไว้หลัง "Lưu những gì?"
    // ยังเป็น opt-in: ไม่กดอะไร = ไม่ยินยอม
    <section className="flex flex-col gap-2 rounded-2xl border border-neutral-200 bg-white px-3 py-2.5">
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 text-sm font-semibold">{t("guest.consent.title")}</p>
        <form action={declineGuestAction}>
          <input type="hidden" name="tableCode" value={tableCode} />
          <button type="submit" className="rounded-full px-3 py-1.5 text-sm font-medium text-neutral-600">
            {t("guest.consent.decline")}
          </button>
        </form>
        <form action={acceptGuestAction}>
          <input type="hidden" name="tableCode" value={tableCode} />
          <button type="submit" className="rounded-full bg-neutral-900 px-3.5 py-1.5 text-sm font-semibold text-white">
            {t("guest.consent.accept")}
          </button>
        </form>
      </div>
      <details className="text-xs text-neutral-500">
        <summary className="w-fit cursor-pointer list-none underline-offset-2 hover:underline [&::-webkit-details-marker]:hidden">
          {t("guest.consent.more")}
        </summary>
        <p className="pt-1">{t("guest.consent.body")}</p>
      </details>
    </section>
  );
}

/** ลิงก์เล็ก "ลืมเครื่องนี้" — แสดงเฉพาะเมื่อยินยอมแล้ว · ลบข้อมูลของเชนนี้ทันที */
export async function ForgetGuestLink({ tableCode }: { tableCode: string }) {
  const { t } = await getT();

  return (
    // ลิงก์เล็กท้ายหน้า ไม่ขีดเส้นใต้ + บอกว่าลืมอะไร (รีวิวมือถือ: เดิมขีดเส้นใต้กลางจอ ไม่มีคำอธิบาย)
    <form action={forgetGuestAction} className="flex flex-wrap items-center justify-center gap-x-1.5 text-xs text-neutral-400">
      <input type="hidden" name="tableCode" value={tableCode} />
      <span>{t("guest.forget.hint")}</span>
      <button type="submit" className="font-medium text-neutral-600 hover:underline">
        {t("guest.forget")}
      </button>
    </form>
  );
}
