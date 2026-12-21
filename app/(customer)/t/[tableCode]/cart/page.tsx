import Image from "next/image";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { LiveRefresh } from "@/components/live-refresh";
import { PromoLineNote } from "@/components/promo-line-note";
import { menuPricesAreFinal } from "@/lib/bill";
import { formatMoney } from "@/lib/money";
import { getCart, getPlacedOrders } from "@/lib/server/cart";
import { getT } from "@/lib/server/locale";
import { getLineNameTranslations } from "@/lib/server/menu-i18n-lines";
import { getLineImages } from "@/lib/server/menu-line-images";
import { resolveCustomerContext } from "@/lib/server/service-session";

import { CartLineControls } from "../_components/cart-line-controls";
import { CustomerHeader } from "../_components/customer-header";
import { PlaceOrderForm } from "../_components/place-order-form";
import { PageSlide } from "../_components/page-slide";

/**
 * ตะกร้า (บทที่ 7)
 *
 * ตะกร้าคือ Order ที่ status = DRAFT ในฐานข้อมูล ไม่ใช่ state ในเบราว์เซอร์
 * ผลที่ตามมาที่ตั้งใจให้เป็น: refresh ทิ้งแล้วกลับมาใหม่ของยังอยู่ครบ และ
 * เพื่อนที่โต๊ะเดียวกันเปิดหน้านี้จากอีกเครื่องก็เห็นตะกร้าใบเดียวกัน
 *
 * ยอดที่แสดงตรงนี้เป็น subtotal ล้วน ๆ ยังไม่รวมเซอร์วิสชาร์จกับ VAT
 * เพราะการคิดบิลเต็ม (ลำดับ service charge → VAT) เป็นงานของบทที่ 10
 * ที่ต้อง snapshot อัตราลงบิลตอนปิดการขาย
 *
 * ── ตะกร้าร่วมของโต๊ะ (แก้ 2026-09-25) ─────────────────────────────────────
 * มือถือหลายเครื่องที่โต๊ะเดียวกันเพิ่มลงตะกร้าใบเดียว ใครกดส่งก็ส่งทั้งใบ — ถูกตามออกแบบ (หนึ่งบิลต่อโต๊ะ)
 * แต่เดิมหน้านี้ไม่บอก และไม่ refresh เอง: เครื่องที่สองยังเห็นตะกร้าเก่า/เห็นตะกร้าว่างเฉย ๆ แล้วเข้าใจว่า
 * "ออร์เดอร์ของฉันหาย" (ของไม่หาย — ไปกับออร์เดอร์ของอีกเครื่อง) → บอกว่าเป็นตะกร้าร่วม ·
 * ฟัง realtime ของโต๊ะ (`cart.changed` / `order.placed`) · ตะกร้าว่างแต่โต๊ะส่งไปแล้ว = บอกว่าส่งแล้ว
 */
export default async function CartPage({
  params,
}: {
  params: Promise<{ tableCode: string }>;
}) {
  const { t, locale } = await getT();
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

  const cart = await getCart(context.session.id);
  // ชื่อตามภาษาที่ลูกค้าเลือก (แสดงเท่านั้น — บิลยังเก็บ nameSnapshot ภาษาหลัก)
  const names = await getLineNameTranslations(context.branch.tenantId, cart?.items ?? [], locale);
  const lines = cart?.items ?? [];
  // รูปเมนูข้างบรรทัด (feedback อาจารย์ 2026-11-07) — แสดงผลเท่านั้น
  const images = await getLineImages(context.branch.tenantId, lines);
  const itemCount = lines.reduce((sum, line) => sum + line.quantity, 0);
  // ตะกร้าว่าง: เคยส่งอะไรไปแล้วไหม (อาจเป็นอีกเครื่องที่โต๊ะเดียวกันเพิ่งกดส่ง)
  const alreadySent = lines.length === 0 && (await getPlacedOrders(context.session.id)).length > 0;

  return (
    <>
      <CustomerHeader
        tableName={context.table.name}
        branch={context.branch}
        currency={currency}
        backHref={`/t/${tableCode}`}
      />

      <PageSlide>
      <main className="flex flex-1 flex-col gap-4 px-4 py-4 pb-40">
        {/* อีกเครื่องที่โต๊ะเดียวกันเพิ่ม/ส่ง → หน้านี้โหลดใหม่เอง (ไม่แสดงอะไรบนจอ ท่าเดียวกับหน้าเมนู) */}
        <LiveRefresh src={`/api/realtime?table=${tableCode}`} className="sr-only" />

        <h1 className="text-xl font-semibold">{t("customer.cart.title", { name: context.table.name })}</h1>

        {lines.length > 0 ? <p className="-mt-2 text-sm text-neutral-500">{t("customer.cart.shared")}</p> : null}

        {lines.length === 0 ? (
          <div className="flex flex-col items-start gap-3 rounded-xl border border-dashed border-neutral-300 p-6">
            <p className="text-sm text-neutral-600">
              {t(alreadySent ? "customer.cart.sentAlready" : "customer.cart.empty")}
            </p>
            <div className="flex flex-wrap gap-2">
              {alreadySent ? (
                <Link
                  href={`/t/${tableCode}/orders`}
                  transitionTypes={["nav-forward"]}
                  className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white"
                >
                  {t("customer.cart.viewOrders")}
                </Link>
              ) : null}
              <Link
                href={`/t/${tableCode}`}
                transitionTypes={["nav-back"]}
                className={
                  alreadySent
                    ? "rounded-lg border border-neutral-300 px-4 py-2 text-sm font-medium"
                    : "rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white"
                }
              >
                {t("customer.browseMenu")}
              </Link>
            </div>
          </div>
        ) : (
          <ul className="flex flex-col gap-2">
            {lines.map((line) => (
              <li
                key={line.id}
                className="flex items-start gap-3 rounded-2xl border border-neutral-200 bg-white p-3"
              >
                {images.has(line.menuItemId) ? (
                  <Image
                    src={images.get(line.menuItemId)!}
                    alt=""
                    width={128}
                    height={128}
                    className="size-16 shrink-0 rounded-2xl object-cover"
                  />
                ) : null}
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="leading-snug font-semibold">{names.items.get(line.menuItemId) ?? line.nameSnapshot}</span>

                  {line.modifiers.length > 0 ? (
                    <span className="text-sm text-neutral-500">
                      {line.modifiers
                        .map((modifier) => names.modifiers.get(modifier.modifierId) ?? modifier.nameSnapshot)
                        .join(" · ")}
                    </span>
                  ) : null}

                  {line.note ? (
                    <span className="text-sm text-amber-700">{t("common.note", { note: line.note })}</span>
                  ) : null}

                  {/* แถวล่าง: ยอดบรรทัด (ตัวหนา) ซ้าย · ปุ่ม − จำนวน + ขวา — แบบตะกร้าในคลิปตัวอย่าง */}
                  <div className="flex items-end justify-between gap-2 pt-1">
                    <span className="flex flex-col">
                      <span className="text-[15px] font-bold whitespace-nowrap">{formatMoney(line.lineTotal, currency)}</span>
                      {line.quantity > 1 ? (
                        // ราคาต่อชิ้นที่ล็อกไว้ตอนใส่ตะกร้า (หลังโปร) — ให้ × จำนวน = ยอดบรรทัดเสมอ
                        <span className="text-xs whitespace-nowrap text-neutral-500">
                          {formatMoney(line.unitPriceSnapshot - line.unitDiscount + line.modifierTotal, currency)} × {line.quantity}
                        </span>
                      ) : null}
                    </span>
                    <CartLineControls tableCode={tableCode} orderItemId={line.id} quantity={line.quantity} />
                  </div>
                  <PromoLineNote
                    name={line.promotionNameSnapshot}
                    amount={line.unitDiscount * line.quantity}
                    currency={currency}
                    className="text-neutral-600"
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </main>

      {lines.length > 0 ? (
        <div className="fixed inset-x-0 bottom-0 mx-auto w-full max-w-md border-t border-neutral-200 bg-white px-3 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
          <div className="flex items-baseline justify-between pb-2 text-sm">
            <span className="text-neutral-600">{t("customer.cart.subtotal")}</span>
            <span className="text-lg font-semibold">{formatMoney(cart?.subtotal ?? 0, currency)}</span>
          </div>
          {/* ร้านที่ราคาเมนู = ราคาจ่ายจริง ไม่ต้องเตือน (menuPricesAreFinal) */}
          {menuPricesAreFinal(context.branch) ? null : (
            <p className="pb-2 text-xs text-neutral-500">{t("common.taxHint")}</p>
          )}

          <PlaceOrderForm
            tableCode={tableCode}
            subtotal={cart?.subtotal ?? 0}
            itemCount={itemCount}
            currency={currency}
          />
        </div>
      ) : null}
      </PageSlide>
    </>
  );
}
