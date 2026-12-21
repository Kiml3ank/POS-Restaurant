import type { CSSProperties } from "react";
import Image from "next/image";
import Link from "next/link";

import { BrandLogo } from "@/components/brand-logo";
import { FloatingDish } from "@/components/floating-dish";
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
import { PageSlide } from "./_components/page-slide";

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
  searchParams,
}: {
  params: Promise<{ tableCode: string }>;
  searchParams: Promise<{ cat?: string }>;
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
    // หน้าต้อนรับ (2026-12-21 · ผู้ใช้: หน้าเดิม "น่าเบื่อ") — โลโก้ · ชื่อร้าน · โต๊ะ · จานลอยจากเมนูจริง (รูปตัดพื้นหลัง) · ปุ่มใหญ่
    const showcase = (await getCustomerMenu(branch, locale))
      .flatMap((category) => category.items)
      .filter((item) => item.imageCutout && item.imageUrl)
      .slice(0, 3);
    const spots = [
      "left-[-28px] top-6 size-[150px] rotate-[-8deg]",
      "right-[-24px] top-0 size-[170px] rotate-[10deg]",
      "left-1/2 top-[118px] size-[200px] -translate-x-1/2",
    ];

    return (
      <main className="relative flex min-h-dvh flex-1 flex-col overflow-hidden bg-[radial-gradient(circle_at_50%_30%,#ffffff_0%,#f3f1ec_65%,#ebe7df_100%)] px-6 pt-5 pb-[max(20px,env(safe-area-inset-bottom))]">
        {/* หน้านี้คือ "หน้าล็อกอิน" ของลูกค้า — ต้องเลือกภาษาได้ก่อนกดอะไรทั้งนั้น */}
        <div className="flex items-center justify-between gap-3">
          <BrandLogo className="w-28" />
          <LocaleSwitcher className="shrink-0 text-neutral-700" />
        </div>

        {showcase.length > 0 ? (
          <div aria-hidden className="relative mx-auto mt-4 h-[320px] w-full max-w-[360px]">
            {showcase.map((item, at) => (
              // กล่องนอกวางตำแหน่ง/หมุน · กล่องในลอยขึ้นลง (แอนิเมชันใช้ `translate` จะทับ `-translate-x-1/2` ถ้าอยู่กล่องเดียว)
              <div key={item.id} className={`absolute ${spots[at]}`}>
                <div className="welcome-dish relative size-full" style={{ "--d": `${at * 0.35}s` } as CSSProperties}>
                  <FloatingDish src={item.imageUrl!} alt="" sizes="200px" priority shadow="lg" />
              </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="h-16" />
        )}

        <div className="mt-auto flex flex-col items-center gap-1 pt-4 text-center">
          <p className="welcome-rise text-sm text-neutral-500">{t("customer.welcome.kicker")}</p>
          <p className="welcome-rise text-lg font-semibold" style={{ "--d": "0.08s" } as CSSProperties}>
            {branchDisplayName(branch, locale)}
          </p>
          <h1 className="welcome-rise pt-2 text-[30px] leading-tight font-bold text-balance" style={{ "--d": "0.16s" } as CSSProperties}>
            {t("customer.welcome.title", { name: t("salePoint.tableNamed", { name: table.name }) })}
          </h1>
          <p className="welcome-rise max-w-[30ch] pt-1 text-sm text-neutral-600" style={{ "--d": "0.24s" } as CSSProperties}>
            {t("customer.welcome")}
          </p>
        </div>

        <div className="welcome-rise welcome-nudge pt-6" style={{ "--d": "0.34s" } as CSSProperties}>
          <OpenSessionForm tableCode={table.tableCode} tableName={table.name} />
        </div>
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

  /**
   * สามมุมมองบน URL เดียว (2026-12-21 · ผู้ใช้: สแกนแล้วเห็นประเภทอาหารก่อน มี "ทั้งหมด" อยู่บนสุด)
   * - ไม่มี `?cat` = หน้าเลือกหมวด (การ์ดใหญ่ + "Tất cả món")
   * - `?cat=all` = ทุกหมวด · `?cat=<id>` = หมวดเดียว (id แปลก/หมวดที่หายไป = ทุกหมวด ไม่ 404)
   * `<PageSlide key={view}>` → เปลี่ยนมุมมอง = ถอด/ใส่ใหม่ ภาพจึงเลื่อนเหมือนเปลี่ยนหน้า
   */
  const { cat } = await searchParams;
  const view = cat === undefined ? "home" : "list";
  const shown = view === "list" && cat !== "all" ? menu.filter((category) => category.id === cat) : menu;
  const visibleMenu = shown.length > 0 ? shown : menu;
  const activeCat = view === "list" && cat !== "all" && shown.length > 0 ? cat : "all";
  const menuHref = (target: string) => `/t/${table.tableCode}?cat=${target}`;

  return (
    <>
      <CustomerHeader
        tableName={table.name}
        branch={branch}
        currency={currency}
        backHref={view === "list" ? `/t/${table.tableCode}` : undefined}
        cart={{
          href: `/t/${table.tableCode}/cart`,
          itemCount: cartItemCount,
          subtotal: cart?.subtotal ?? 0,
        }}
      />

      <PageSlide key={view}>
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

        {view === "home" ? (
          <section className="flex flex-col gap-3">
            <h1 className="text-[22px] leading-tight font-bold">{t("customer.menu.pickCategory")}</h1>
            {/* "ทั้งหมด" บนสุด เต็มแถว แล้วการ์ดหมวดสองคอลัมน์ — รูปของหมวด = รูปจานแรกที่มีรูป */}
            <Link
              href={menuHref("all")}
              transitionTypes={["nav-forward"]}
              className="flex items-center justify-between rounded-2xl bg-neutral-900 px-5 py-4 text-white"
            >
              <span className="flex flex-col">
                <span className="text-lg font-bold">{t("customer.menu.all")}</span>
                <span className="text-sm text-white/70">
                  {t("customer.menu.itemCount", { count: menu.reduce((sum, category) => sum + category.items.length, 0) })}
                </span>
              </span>
              <span aria-hidden className="text-2xl leading-none">›</span>
            </Link>
            <ul className="grid grid-cols-2 gap-3">
              {menu.map((category, index) => {
                // ปกหมวด: รูปจานตัดพื้นหลังก่อน (ลอยแบบคลิป) ไม่มีค่อยใช้รูปถ่ายใบแรก
                const coverItem =
                  category.items.find((item) => item.imageCutout) ?? category.items.find((item) => item.imageUrl);
                const cover = coverItem?.imageUrl ?? null;
                return (
                  <li key={category.id} className="dish-card-in" style={{ "--i": index + 1 } as CSSProperties}>
                    <Link
                      href={menuHref(category.id)}
                      transitionTypes={["nav-forward"]}
                      className="flex h-full flex-col items-center gap-2 rounded-2xl border border-neutral-200 bg-white px-3 pt-4 pb-3 text-center"
                    >
                      {cover && coverItem?.imageCutout ? (
                        <span className="relative size-24">
                          <FloatingDish src={cover} alt="" sizes="96px" />
                        </span>
                      ) : cover ? (
                        <Image
                          src={cover}
                          alt=""
                          width={192}
                          height={192}
                          className="size-24 rounded-full object-cover shadow-[0_10px_20px_-10px_rgba(0,0,0,0.45)]"
                        />
                      ) : (
                        <span aria-hidden className="size-24 rounded-full bg-neutral-100" />
                      )}
                      <span className="line-clamp-2 leading-snug font-semibold">{category.name}</span>
                      <span className="text-xs text-neutral-500">
                        {t("customer.menu.itemCount", { count: category.items.length })}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        {/* แนะนำเมนู (ขั้นที่ 5a) — เฉพาะตัวก่อน แล้วค่อยของทั้งร้าน · ว่าง = ไม่แสดง */}
        {view === "home" ? (
          <>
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
          </>
        ) : null}

        {view === "list" ? (
          // แถวหมวดติดใต้หัวจอตอนเลื่อน (รีวิวมือถือ) · ชิปแรก = ทั้งหมด · ชิปที่เลือกพื้นทึบ
          <nav className="sticky top-[64px] z-[5] -mx-4 flex flex-none gap-2 overflow-x-auto bg-neutral-50/95 px-4 py-2 backdrop-blur [scrollbar-width:none]">
            {[{ id: "all", name: t("customer.menu.all") }, ...menu].map((category) => (
              <Link
                key={category.id}
                href={menuHref(category.id)}
                replace
                aria-current={activeCat === category.id ? "page" : undefined}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-sm ${
                  activeCat === category.id
                    ? "border-neutral-900 bg-neutral-900 font-semibold text-white"
                    : "border-neutral-300 bg-white"
                }`}
              >
                {category.name}
              </Link>
            ))}
          </nav>
        ) : null}

        {menu.length === 0 ? (
          <p className="text-sm text-neutral-600">{t("customer.menu.empty")}</p>
        ) : null}

        {(view === "list" ? visibleMenu : []).map((category) => (
          <section key={category.id} id={`category-${category.id}`} className="flex scroll-mt-32 flex-col gap-2">
            <h2 className="text-lg font-semibold">{category.name}</h2>

            {/* กริดสองคอลัมน์ (2026-12-21 · ผู้ใช้เลือก "Dish list"): จานลอยใหญ่ · ชื่อ · ราคา · ปุ่ม + กลมมุมขวาล่าง
                ทั้งการ์ดเป็นลิงก์ไปหน้าจาน (ปุ่ม + เป็นสัญลักษณ์ — ทุกจานต้องเลือกตัวเลือกก่อนใส่ตะกร้า) */}
            <ul className="grid grid-cols-2 gap-3">
              {category.items.map((item, index) => (
                <li key={item.id} className="dish-card-in" style={{ "--i": index } as CSSProperties}>
                  <Link
                    href={`/t/${table.tableCode}/item/${item.id}`}
                    transitionTypes={["nav-forward"]}
                    className="relative flex h-full flex-col rounded-3xl bg-white p-3 pb-4 shadow-[0_8px_24px_-14px_rgba(0,0,0,0.25)] ring-1 ring-neutral-200/70"
                  >
                    <span className="relative mx-auto mb-2 block size-[124px]">
                      {item.imageUrl && item.imageCutout ? (
                        <FloatingDish src={item.imageUrl} alt="" sizes="124px" />
                      ) : item.imageUrl ? (
                        <Image
                          src={item.imageUrl}
                          alt=""
                          fill
                          sizes="124px"
                          className="rounded-full object-cover shadow-[0_10px_20px_-10px_rgba(0,0,0,0.45)]"
                        />
                      ) : (
                        <span aria-hidden className="absolute inset-2 rounded-full bg-neutral-100" />
                      )}
                    </span>

                    <span className="line-clamp-2 min-h-[2.6em] text-[15px] leading-snug font-semibold">{item.name}</span>
                    <span className="mt-1 pr-10">
                      <PriceTag
                        price={item.basePrice}
                        listPrice={item.listPrice}
                        promotionName={item.promotionName}
                        currency={currency}
                        align="start"
                        className="font-bold"
                      />
                    </span>
                    <span
                      aria-hidden
                      className="absolute right-3 bottom-3 flex size-9 items-center justify-center rounded-full bg-neutral-900 text-white"
                    >
                      <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round">
                        <path d="M4 10h12M10 4v12" />
                      </svg>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}

        {guestConsent === "consented" ? <ForgetGuestLink tableCode={table.tableCode} /> : null}
      </main>

      <nav className="fixed inset-x-0 bottom-0 mx-auto flex w-full max-w-md gap-2 border-t border-neutral-200 bg-white px-3 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
        <Link
          href={`/t/${table.tableCode}/orders`}
          transitionTypes={["nav-forward"]}
          className="flex-1 rounded-lg border border-neutral-300 px-4 py-3 text-center text-sm font-medium"
        >
          {t("customer.nav.orders")}
        </Link>
        <Link
          href={`/t/${table.tableCode}/cart`}
          transitionTypes={["nav-forward"]}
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
      </PageSlide>
    </>
  );
}
