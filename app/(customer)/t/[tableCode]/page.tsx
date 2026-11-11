import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";

import { branchDisplayName } from "@/lib/branch-name";
import { LiveRefresh } from "@/components/live-refresh";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { PriceTag } from "@/components/price-tag";
import { RefreshAt } from "@/components/refresh-at";
import { refreshDelay } from "@/lib/refresh-delay";
import { getCart } from "@/lib/server/cart";
import { currentGuestDeviceId, getGuestConsent } from "@/lib/server/guest-device";
import { getT } from "@/lib/server/locale";
import { getCustomerMenu } from "@/lib/server/menu";
import { nextPromotionChangeAt } from "@/lib/server/promotions";
import {
  FAVORITES_LIMIT,
  getDeviceFavorites,
  getHotItems,
  HOT_LIMIT,
  HOT_MIN_SHOWN,
  pickSuggestions,
  type RankedItem,
} from "@/lib/server/menu-suggestions";
import { resolveCustomerContext } from "@/lib/server/service-session";

import { ForgetGuestLink, GuestConsentBanner } from "./_components/guest-consent";
import { SuggestionStrip } from "./_components/menu-suggestions";

import { CustomerHeader } from "./_components/customer-header";
import { OpenSessionForm } from "./_components/open-session-form";

/**
 * หน้าเมนูลูกค้า — ปลายทางของ QR ประจำโต๊ะ (บทที่ 5-6)
 *
 * ทั้งหน้าเป็น React Server Component ยกเว้นฟอร์มเปิดโต๊ะ เพราะลูกค้าอยู่บน
 * เน็ตมือถือที่อาจอ่อนมาก ยิ่งส่ง JS ไปน้อยยิ่งเห็นเมนูเร็ว
 *
 * ข้อมูลเมนูดึงจาก Prisma ครั้งเดียวจบด้วย getCustomerMenu() ไม่ยิงทีละหมวด
 * และกรอง isAvailable = true ทุกชั้นตั้งแต่ใน query ไม่ใช่มากรองทีหลังใน JS
 *
 * หน้านี้เป็น dynamic โดยอัตโนมัติเพราะ resolveCustomerContext() อ่าน cookie
 * ซึ่งเป็น request-time API จึงไม่ถูก prerender ตอน build
 */
export default async function CustomerMenuPage({
  params,
}: {
  params: Promise<{ tableCode: string }>;
}) {
  const { t, locale } = await getT();
  const { tableCode } = await params;
  const context = await resolveCustomerContext(tableCode);

  // QR ที่ชี้ไปโต๊ะที่ถูกลบ/ปิดใช้งาน หรือรหัสมั่ว — ไม่บอกรายละเอียดว่าพลาดตรงไหน
  if (!context) {
    notFound();
  }

  // สกุลเงินมาจากสาขาเสมอ ห้าม hardcode บาท — สาขาลาว/เวียดนามใช้คนละสกุล
  const currency = context.branch.currency;

  const { table, branch, session } = context;

  if (!session) {
    return (
      <main className="flex flex-1 flex-col gap-6 p-6">
        {/* หน้านี้คือ "หน้าล็อกอิน" ของลูกค้า — ต้องเลือกภาษาได้ก่อนกดอะไรทั้งนั้น */}
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-3">
            <p className="truncate text-xs tracking-wide text-neutral-500 uppercase">{branchDisplayName(branch, locale)}</p>
            <LocaleSwitcher className="shrink-0 text-neutral-700" />
          </div>
          <h1 className="text-3xl font-semibold">{t("salePoint.tableNamed", { name: table.name })}</h1>
          <p className="text-sm text-neutral-600">{t("customer.welcome")}</p>
        </div>

        <OpenSessionForm
          tableCode={table.tableCode}
          tableName={table.name}
        />
      </main>
    );
  }

  const [menu, cart, guestConsent, hotRanked, deviceId, nextPromotionChange] = await Promise.all([
    getCustomerMenu(branch, locale),
    getCart(session.id),
    getGuestConsent(branch.tenantId),
    getHotItems(branch.id),
    currentGuestDeviceId(branch.tenantId),
    // เวลาที่ราคาโปรจะเปลี่ยน — หน้าที่เปิดค้างข้าม 17:00 โหลดใหม่เอง (spec โปรโมชัน §6.4)
    nextPromotionChangeAt(branch),
  ]);
  // ไม่ยินยอม = null = ไม่ query ประวัติเลย (ขั้นที่ 4)
  const favoriteRanked = deviceId ? await getDeviceFavorites(deviceId, session.id) : [];

  // เมนูที่ขายได้ตอนนี้ — ตัวกรองของทั้งสองแถบ (ไม่ตัดสิน "ขายได้" ซ้ำนอก menu-resolve.ts)
  const sellable = new Map(menu.flatMap((category) => category.items).map((item) => [item.id, item]));
  const sellableIds = new Set(sellable.keys());
  const toCards = (ranked: RankedItem[]) => ranked.map((row) => sellable.get(row.menuItemId)!);
  const hotItems = toCards(pickSuggestions(hotRanked, sellableIds, HOT_LIMIT, HOT_MIN_SHOWN));
  const favoriteItems = toCards(pickSuggestions(favoriteRanked, sellableIds, FAVORITES_LIMIT, 1));
  const cartItemCount = cart?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0;

  return (
    <>
      <CustomerHeader
        tableName={table.name}
        branch={branch}
        currency={currency}
        cart={{
          href: `/t/${table.tableCode}/cart`,
          itemCount: cartItemCount,
          subtotal: cart?.subtotal ?? 0,
        }}
      />

      <main className="flex flex-1 flex-col gap-6 px-4 py-4 pb-28">
        {/*
          เมนูเปลี่ยนได้ระหว่างที่ลูกค้านั่งอ่านอยู่ (โมดูล 04)
          ครัวกด "ของหมด" ตอนสองทุ่ม แต่หน้านี้เปิดค้างมาตั้งแต่ทุ่มครึ่ง —
          ถ้าไม่มีตัวรับสัญญาณ ลูกค้าจะเห็นของที่หมดไปแล้วและกดสั่ง

          `?table=` เพื่อให้ได้ event ของโต๊ะตัวเองเท่านั้น ส่วน menu.changed
          เป็น event ระดับสาขาที่อยู่ในรายชื่อ CUSTOMER_BROADCAST_EVENTS
          จึงถูกส่งถึงทุกโต๊ะ (ดู lib/realtime-events.ts)

          ไม่ได้แสดงข้อความอะไรบนหน้าเมนู — ลูกค้าไม่ต้องรู้ว่ามีสายอยู่
          ต่างจากจอครัวที่ไฟ "สดอยู่" คือข้อมูลสำคัญของคนทำงาน
        */}
        <LiveRefresh src={`/api/realtime?table=${tableCode}`} className="sr-only" />
        <RefreshAt delayMs={refreshDelay(nextPromotionChange)} />

        {/*
          พนักงานย้าย/รวมโต๊ะให้แล้ว — ต้องบอกตรง ๆ ว่าของที่สั่งต่อจากนี้เข้าบิลไหน
          ห้ามสลับชื่อโต๊ะบนจอเงียบ ๆ เพราะคนที่นั่งอยู่จะไม่เข้าใจว่าทำไม
          มือถือขึ้นเป็นอีกโต๊ะ แล้วจะเรียกพนักงานมาถามทุกครั้ง
        */}
        {context.mergedFromTableName ? (
          <p className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            {t("customer.menu.moved", { from: context.mergedFromTableName, to: session.salePoint.name })}
          </p>
        ) : null}

        {/* ขอความยินยอมให้จำเครื่อง (ขั้นที่ 4) — อยู่ในเนื้อหาที่เลื่อนได้ ไม่บังปุ่มตะกร้า · ไม่กด = ไม่ยินยอม */}
        {guestConsent === "unknown" ? <GuestConsentBanner tableCode={table.tableCode} /> : null}

        {/* แนะนำเมนู (ขั้นที่ 5a) — เฉพาะตัวก่อน แล้วค่อยของทั้งร้าน · ว่าง = ไม่แสดง */}
        <SuggestionStrip
          title={t("customer.suggest.favorites")}
          tableCode={table.tableCode}
          currency={currency}
          items={favoriteItems}
        />
        <SuggestionStrip
          title={t("customer.suggest.hot")}
          tableCode={table.tableCode}
          currency={currency}
          items={hotItems}
        />

        <nav className="flex gap-2 overflow-x-auto pb-1">
          {menu.map((category) => (
            <a
              key={category.id}
              href={`#category-${category.id}`}
              className="shrink-0 rounded-full border border-neutral-300 px-3 py-1.5 text-sm"
            >
              {category.name}
            </a>
          ))}
        </nav>

        {menu.length === 0 ? (
          <p className="text-sm text-neutral-600">{t("customer.menu.empty")}</p>
        ) : null}

        {menu.map((category) => (
          <section key={category.id} id={`category-${category.id}`} className="flex flex-col gap-2">
            <h2 className="text-lg font-semibold">{category.name}</h2>

            <ul className="flex flex-col gap-2">
              {category.items.map((item) => (
                <li key={item.id}>
                  <Link
                    href={`/t/${table.tableCode}/item/${item.id}`}
                    className="flex items-center gap-3 rounded-xl border border-neutral-200 bg-white p-3"
                  >
                    {item.imageUrl ? (
                      <Image
                        src={item.imageUrl}
                        alt=""
                        width={64}
                        height={64}
                        className="size-16 shrink-0 rounded-lg object-cover"
                      />
                    ) : null}

                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="font-medium">{item.name}</span>
                      {item.description ? (
                        <span className="truncate text-sm text-neutral-500">
                          {item.description}
                        </span>
                      ) : null}
                      {item.hasOptions ? (
                        <span className="text-xs text-neutral-400">{t("common.hasOptions")}</span>
                      ) : null}
                    </div>

                    <PriceTag
                      price={item.basePrice}
                      listPrice={item.listPrice}
                      promotionName={item.promotionName}
                      currency={currency}
                      className="shrink-0 font-medium"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}

        {guestConsent === "consented" ? <ForgetGuestLink tableCode={table.tableCode} /> : null}
      </main>

      <nav className="fixed inset-x-0 bottom-0 mx-auto flex w-full max-w-md gap-2 border-t border-neutral-200 bg-white p-3">
        <Link
          href={`/t/${table.tableCode}/orders`}
          className="flex-1 rounded-lg border border-neutral-300 px-4 py-3 text-center text-sm font-medium"
        >
          {t("customer.nav.orders")}
        </Link>
        <Link
          href={`/t/${table.tableCode}/cart`}
          aria-disabled={cartItemCount === 0}
          className={`flex-1 rounded-lg px-4 py-3 text-center text-sm font-medium ${
            cartItemCount === 0
              ? "pointer-events-none bg-neutral-200 text-neutral-500"
              : "bg-neutral-900 text-white"
          }`}
        >
          {cartItemCount === 0
            ? t("customer.nav.cartEmpty")
            : t("customer.nav.viewCart", { count: cartItemCount })}
        </Link>
      </nav>
    </>
  );
}
