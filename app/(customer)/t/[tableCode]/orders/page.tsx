import Image from "next/image";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { LiveRefresh } from "@/components/live-refresh";
import { OrderChime } from "@/components/order-chime";
import { displayOrderNumber } from "@/lib/order-number";
import { PromoLineNote } from "@/components/promo-line-note";
import { menuPricesAreFinal } from "@/lib/bill";
import { formatMoney } from "@/lib/money";
import { orderItemStatusKey, orderStatusKey } from "@/lib/order-status";
import { getPlacedOrders } from "@/lib/server/cart";
import { getT } from "@/lib/server/locale";
import { getLineNameTranslations } from "@/lib/server/menu-i18n-lines";
import { getLineImages } from "@/lib/server/menu-line-images";
import { getGuestConsent } from "@/lib/server/guest-device";
import { resolveCustomerContext } from "@/lib/server/service-session";

import { ForgetGuestLink } from "../_components/guest-consent";

import { CustomerHeader } from "../_components/customer-header";
import { requestBillAction } from "../actions";
import { PageSlide } from "../_components/page-slide";

/**
 * หน้าติดตามออร์เดอร์ของโต๊ะ — ปลายทางหลังกดส่งเข้าครัว (บทที่ 7)
 *
 * สถานะจากครัว push มาเองแบบ realtime แล้ว (บทที่ 8) ผ่าน SSE ที่ /api/realtime
 * — ไม่ใช่ WebSocket เพราะ Route Handler ของ Next.js อัปเกรด connection ไม่ได้
 * (CLAUDE.md หัวข้อ 2) ตัวรับอยู่ที่ <LiveRefresh> ด้านล่าง
 *
 * สถานะที่แสดงเป็นระดับ "รายการ" ไม่ใช่ระดับบิล เพราะของในบิลเดียวกันเสร็จ
 * ไม่พร้อมกัน (น้ำมาก่อน ครัวร้อนตามมาทีหลัง)
 */
export default async function TableOrdersPage({
  params,
}: {
  params: Promise<{ tableCode: string }>;
}) {
  const { t, tc, locale } = await getT();
  const { tableCode } = await params;
  const context = await resolveCustomerContext(tableCode);

  if (!context) {
    notFound();
  }

  // สกุลเงินมาจากสาขาเสมอ ห้าม hardcode บาท — สาขาลาว/เวียดนามใช้คนละสกุล
  const currency = context.branch.currency;

  if (!context.session) {
    redirect(`/t/${tableCode}`);
  }

  const orders = await getPlacedOrders(context.session.id);
  // ชื่อตามภาษาที่ลูกค้าเลือก (แสดงเท่านั้น — บิลยังเก็บ nameSnapshot ภาษาหลัก)
  const names = await getLineNameTranslations(
    context.branch.tenantId,
    orders.flatMap((order) => order.items),
    locale,
  );
  const images = await getLineImages(
    context.branch.tenantId,
    orders.flatMap((order) => order.items),
  );
  // มีของส่งครัวแล้ว (ไม่นับที่ยกเลิก) = เรียกเช็คบิลได้ — กติกาเดียวกับ requestBill() ฝั่ง server
  const canRequestBill = orders.some((order) => order.status !== "CANCELLED");
  const billRequested = context.session.billRequestedAt !== null;
  const runningTotal = orders
    .filter((order) => order.status !== "CANCELLED")
    .reduce((sum, order) => sum + order.subtotal, 0);

  /**
   * เสียงเมื่อครัว "รับออร์เดอร์" (feedback อาจารย์ 2026-11-07 ข้อ 3) = รายการล่าสุดที่ครัวกดเริ่มทำ
   * ไม่มีปุ่มปิดเสียงบนหน้านี้ — เสียงสั้นครั้งเดียวต่อการรับ และมือถือปิดเสียงเองได้
   */
  const acceptedAt = orders
    .flatMap((order) => order.items)
    .reduce<number | null>((latest, item) => {
      const at = item.startedAt?.getTime() ?? null;
      return at !== null && (latest === null || at > latest) ? at : latest;
    }, null);

  const timeFormatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: context.branch.timezone,
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <>
      <CustomerHeader
        tableName={context.table.name}
        branch={context.branch}
        currency={currency}
        backHref={`/t/${tableCode}`}
      />

      <PageSlide>
      <main className="flex flex-1 flex-col gap-4 px-4 py-4 pb-24">
        <h1 className="text-xl font-semibold">{t("customer.orders.title", { name: context.table.name })}</h1>

        {orders.length === 0 ? (
          <div className="flex flex-col items-start gap-3 rounded-xl border border-dashed border-neutral-300 p-6">
            <p className="text-sm text-neutral-600">{t("customer.orders.empty")}</p>
            <Link
              href={`/t/${tableCode}`}
              transitionTypes={["nav-back"]}
              className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white"
            >
              {t("customer.browseMenu")}
            </Link>
          </div>
        ) : (
          <>
            <p className="flex items-center justify-between gap-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
              <span>{tc("customer.orders.sent", orders.length)}</span>
              {/*
                สถานะจากครัววิ่งมาเองผ่าน SSE (บทที่ 8) — ลูกค้าไม่ต้องกดโหลดใหม่
                และไม่ต้องเรียกพนักงานมาถามว่า "อาหารถึงไหนแล้ว" ซึ่งเป็นเหตุผล
                ครึ่งหนึ่งที่หน้านี้มีอยู่ตั้งแต่แรก

                ต่อสายด้วย ?table= เพื่อให้ฝั่ง server กรองให้เหลือเฉพาะ event ของ
                โต๊ะนี้ (ดู app/api/realtime/route.ts) — มือถือของลูกค้าโต๊ะนี้
                ต้องไม่ได้รับแม้แต่สัญญาณเปล่าของโต๊ะอื่น
              */}
              <LiveRefresh src={`/api/realtime?table=${tableCode}`} className="text-emerald-800" />
              <OrderChime at={acceptedAt} />
            </p>

            <ul className="flex flex-col gap-3">
              {orders.map((order) => (
                <li
                  key={order.id}
                  className="flex flex-col gap-2 rounded-xl border border-neutral-200 bg-white p-3"
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="font-medium tabular-nums">
                      {displayOrderNumber(context.branch.code, order.orderNumber)}
                    </span>
                    <span className="text-sm text-neutral-500">{t(orderStatusKey(order.status))}</span>
                  </div>
                  {/*
                    สองเวลา (feedback อาจารย์ 2026-11-07): "เริ่มเลือก" = createdAt ของออร์เดอร์
                    (ตะกร้าถูกสร้างตอนกดใส่ชิ้นแรก — lib/server/cart.ts) · "ส่ง" = placedAt
                  */}
                  {/* นาทีเดียวกัน = โชว์แค่ "ส่ง" (รีวิวมือถือ: "13:39 · 13:39" ซ้ำ) · ต่างกัน = โชว์สองเวลาตาม feedback อาจารย์ */}
                  <p className="text-xs text-neutral-500 tabular-nums">
                    {order.placedAt && timeFormatter.format(order.placedAt) === timeFormatter.format(order.createdAt)
                      ? t("order.sentAt", { time: timeFormatter.format(order.placedAt) })
                      : `${t("order.addedAt", { time: timeFormatter.format(order.createdAt) })}${
                          order.placedAt ? ` · ${t("order.sentAt", { time: timeFormatter.format(order.placedAt) })}` : ""
                        }`}
                  </p>

                  <ul className="flex flex-col gap-1">
                    {order.items.map((line) => (
                      <li key={line.id} className="flex items-start justify-between gap-3 py-1 text-sm">
                        {images.has(line.menuItemId) ? (
                          <Image
                            src={images.get(line.menuItemId)!}
                            alt=""
                            width={40}
                            height={40}
                            className="size-10 shrink-0 rounded-md object-cover"
                          />
                        ) : null}
                        <span className="min-w-0 flex-1">
                          <span className="font-medium">{line.quantity}×</span>{" "}
                          {names.items.get(line.menuItemId) ?? line.nameSnapshot}
                          {line.modifiers.length > 0 ? (
                            <span className="block text-neutral-500">
                              {line.modifiers
                                .map((modifier) => names.modifiers.get(modifier.modifierId) ?? modifier.nameSnapshot)
                                .join(" · ")}
                            </span>
                          ) : null}
                          <PromoLineNote
                            name={line.promotionNameSnapshot}
                            amount={line.unitDiscount * line.quantity}
                            currency={currency}
                            className="text-neutral-500"
                          />
                        </span>
                        <ItemProgress label={t(orderItemStatusKey(line.status))} step={progressStep(line.status)} />
                      </li>
                    ))}
                  </ul>

                  <div className="flex justify-between border-t border-neutral-100 pt-2 text-sm">
                    <span className="text-neutral-600">{t("customer.orders.orderTotal")}</span>
                    <span className="font-medium">{formatMoney(order.subtotal, currency)}</span>
                  </div>
                </li>
              ))}
            </ul>

            <div className="flex justify-between rounded-xl bg-neutral-100 px-3 py-3">
              <span className="text-sm text-neutral-600">
                {t(menuPricesAreFinal(context.branch) ? "customer.orders.tableTotalFinal" : "customer.orders.tableTotal")}
              </span>
              <span className="font-semibold">{formatMoney(runningTotal, currency)}</span>
            </div>

            {/* เรียกเช็คบิลแล้ว — บอกให้ชัดว่าไม่ต้องกดซ้ำ (ปุ่มหายจากแถบล่าง) · หายเองเมื่อพนักงานรับเงินแล้วรอบปิด */}
            {billRequested ? (
              <p role="status" className="rounded-xl bg-neutral-900 px-4 py-3 text-sm font-medium text-white">
                {t("customer.bill.requested")}
              </p>
            ) : null}
          </>
        )}
        {(await getGuestConsent(context.branch.tenantId)) === "consented" ? (
          <ForgetGuestLink tableCode={tableCode} />
        ) : null}
      </main>

      <nav className="fixed inset-x-0 bottom-0 mx-auto flex w-full max-w-md gap-2 border-t border-neutral-200 bg-white px-3 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
        <Link
          href={`/t/${tableCode}`}
              transitionTypes={["nav-back"]}
          className={`block flex-1 rounded-lg px-4 py-3 text-center text-sm font-medium ${
            canRequestBill && !billRequested
              ? "border border-neutral-300 text-neutral-900"
              : "bg-neutral-900 text-white"
          }`}
        >
          {t("customer.orders.orderMore")}
        </Link>
        {canRequestBill && !billRequested ? (
          <form action={requestBillAction} className="flex-1">
            <input type="hidden" name="tableCode" value={tableCode} />
            <button
              type="submit"
              className="block w-full rounded-lg bg-neutral-900 px-4 py-3 text-center text-sm font-medium text-white"
            >
              {t("customer.bill.request")}
            </button>
          </form>
        ) : null}
      </nav>
      </PageSlide>
    </>
  );
}

/**
 * ความคืบหน้าของรายการเป็นสามขั้น ส่งแล้ว → กำลังทำ → พร้อม (2026-12-21 · รีวิวมือถือ: ข้อความเดียว "Chờ chế biến" ไม่บอกว่าอีกนานไหม)
 * อ่านจาก `OrderItemStatus` ที่มีอยู่ ไม่เพิ่มสถานะ · ยกเลิก = 0 ขั้น (ข้อความบอกเอง)
 */
function progressStep(status: string): number {
  switch (status) {
    case "PLACED":
      return 1;
    case "IN_PROGRESS":
      return 2;
    case "READY":
    case "SERVED":
      return 3;
    default:
      return 0;
  }
}

function ItemProgress({ label, step }: { label: string; step: number }) {
  return (
    <span className="flex w-[104px] shrink-0 flex-col items-end gap-1">
      <span className="text-right text-xs leading-tight font-medium text-neutral-700">{label}</span>
      {step > 0 ? (
        <span aria-hidden className="flex w-full gap-1">
          {[1, 2, 3].map((n) => (
            <span key={n} className={`h-1.5 flex-1 rounded-full ${n <= step ? "bg-neutral-900" : "bg-neutral-200"}`} />
          ))}
        </span>
      ) : null}
    </span>
  );
}
