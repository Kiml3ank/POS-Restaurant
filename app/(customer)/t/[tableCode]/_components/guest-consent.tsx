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
    <section className="flex flex-col gap-3 rounded-xl border border-neutral-200 bg-neutral-50 p-4">
      <div className="flex flex-col gap-1">
        <h2 className="font-semibold">{t("guest.consent.title")}</h2>
        <p className="text-sm text-neutral-600">{t("guest.consent.body")}</p>
      </div>
      <div className="flex gap-2">
        <form action={acceptGuestAction} className="flex-1">
          <input type="hidden" name="tableCode" value={tableCode} />
          <button type="submit" className="w-full rounded-lg bg-neutral-900 px-4 py-2.5 text-sm font-medium text-white">
            {t("guest.consent.accept")}
          </button>
        </form>
        <form action={declineGuestAction} className="flex-1">
          <input type="hidden" name="tableCode" value={tableCode} />
          <button type="submit" className="w-full rounded-lg border border-neutral-300 px-4 py-2.5 text-sm font-medium">
            {t("guest.consent.decline")}
          </button>
        </form>
      </div>
    </section>
  );
}

/** ลิงก์เล็ก "ลืมเครื่องนี้" — แสดงเฉพาะเมื่อยินยอมแล้ว · ลบข้อมูลของเชนนี้ทันที */
export async function ForgetGuestLink({ tableCode }: { tableCode: string }) {
  const { t } = await getT();

  return (
    <form action={forgetGuestAction} className="text-center">
      <input type="hidden" name="tableCode" value={tableCode} />
      <button type="submit" className="text-xs text-neutral-500 underline">
        {t("guest.forget")}
      </button>
    </form>
  );
}
