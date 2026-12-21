import Image from "next/image";

import { FloatingDish } from "@/components/floating-dish";
import Link from "next/link";
import type { ReactNode } from "react";

import { PriceTag } from "@/components/price-tag";
import type { Currency } from "@/lib/generated/prisma/enums";

/**
 * กรอบหน้าเลือกตัวเลือกของจอ POS — ใช้ร่วม `/pos/table/…/menu/[itemId]` และ `/pos/counter/…/menu/[itemId]` (ห้ามก๊อปเป็นชุดที่สอง)
 *
 * หน้าตาตามต้นแบบของผู้ใช้ (`d:\Aiy Nou app\dish-options.html` · 2026-12-21): จอ lg ขึ้นไป = กล่องกว้างสองซีก
 * **รูปจานจริงใหญ่ซีกซ้าย** (แทนจาน 3D ของต้นแบบ — ไม่มีภาพ 3D ของท็อปปิง) + ตัวเลือกซีกขวา · จอแคบ = คอลัมน์เดียว รูปย่อข้างชื่อ
 * · จานที่ไม่มีรูป = คอลัมน์เดียวทุกจอ (ซีกซ้ายว่างเปล่าไม่มีประโยชน์)
 * · `.modal` เป็น flex-col นอก @layer (utility ทับไม่ได้) → การแบ่งซีกทำที่ `<div>` ข้างใน
 * · กล่องที่เลื่อนได้ **ห้ามมี padding ล่าง** — แถบล่าง sticky ของฟอร์มต้องชิดขอบ (ดู item-options-form.tsx)
 */
export function ItemOptionsSheet({
  crumb,
  item,
  currency,
  closeHref,
  closeLabel,
  children,
}: {
  crumb: string;
  item: {
    name: string;
    description: string | null;
    imageUrl: string | null;
    /** รูปตัดพื้นหลังแล้ว (`MenuImage.isCutout`) → จานลอยไม่มีกรอบ · รูปถ่ายธรรมดา → กรอบ 4:3 เดิม */
    imageCutout?: boolean;
    basePrice: number;
    listPrice: number | null;
    promotionName: string | null;
  };
  currency: Currency;
  closeHref: string;
  closeLabel: string;
  children: ReactNode;
}) {
  const split = item.imageUrl !== null;

  return (
    <main className="flex min-h-0 flex-1 items-start justify-center overflow-auto p-4 lg:items-center lg:p-8">
      <div className={`modal w-full max-w-[640px] ${split ? "lg:h-[min(720px,100%)] lg:max-w-[1080px]" : ""}`}>
        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          {split ? (
            /* รูปตามสัดส่วนจริง (4:3) วางกลาง "เวที" — เดิม object-cover เต็มซีกที่สูงกว่ากว้าง = ซูมราว 2 เท่า
               ภาพแตก จานโดนตัด ขอบจานดำโผล่ด้านบน (ผู้ใช้ชี้ 2026-12-21) */
            <div className="hidden flex-none flex-col justify-center gap-5 border-r border-[var(--color-line)] bg-[radial-gradient(120%_90%_at_50%_35%,#f6f5f2_0%,var(--color-neutral-100)_70%)] p-8 lg:flex lg:w-[44%]">
              {item.imageCutout ? (
                // จานตัดพื้นหลังลอยบนเวที ไม่ครอปเป็นกรอบ (ผู้ใช้ชี้ 2026-12-21: กรอบตัดขอบจาน) · เงาวงรีแยกชิ้น ดู floating-dish.tsx
                <div className="relative mx-auto aspect-square w-[88%] flex-none">
                  <FloatingDish src={item.imageUrl!} alt="" sizes="(min-width: 1440px) 420px, 40vw" priority shadow="lg" />
                </div>
              ) : (
                <div className="relative aspect-[4/3] w-full flex-none overflow-hidden rounded-[var(--radius-lg)] shadow-[var(--shadow-lg)]">
                  <Image src={item.imageUrl!} alt="" fill sizes="(min-width: 1440px) 420px, 40vw" className="object-cover" priority />
                </div>
              )}
              {item.description ? (
                <p className="text-[15px] leading-relaxed text-[var(--color-neutral-700)]">{item.description}</p>
              ) : null}
            </div>
          ) : null}

          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <div className="flex flex-none items-center gap-4 border-b border-[var(--color-line)] p-4 lg:px-6 lg:py-5">
              {split ? (
                <div className="flex-none lg:hidden">
                  <Image
                    src={item.imageUrl!}
                    alt=""
                    width={144}
                    height={144}
                    className={item.imageCutout ? "size-16 object-contain" : "size-16 rounded-[var(--radius-md)] object-cover"}
                  />
                </div>
              ) : null}
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="kicker truncate">{crumb}</span>
                <h1 className="display text-[22px] leading-tight lg:text-[26px]">{item.name}</h1>
                <PriceTag
                  price={item.basePrice}
                  listPrice={item.listPrice}
                  promotionName={item.promotionName}
                  currency={currency}
                  align="start"
                  className="display text-[17px]"
                />
              </div>
              {/* ✕ แทนปุ่ม "Hủy, quay lại thực đơn" — หน้านี้มี URL ของตัวเอง ปุ่ม back ของเบราว์เซอร์ใช้ได้ด้วย */}
              <Link
                href={closeHref}
                aria-label={closeLabel}
                title={closeLabel}
                className="flex size-11 flex-none items-center justify-center self-start rounded-full border border-[var(--color-line)] bg-[var(--color-bg)] text-[18px] transition-colors hover:bg-[var(--color-accent-100)]"
              >
                ✕
              </Link>
            </div>

            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-4 pt-4 lg:px-6 lg:pt-5">
              {children}
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
