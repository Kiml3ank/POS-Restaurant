"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { FloatingDish } from "@/components/floating-dish";
import { useT } from "@/components/i18n-provider";

/**
 * ปัดซ้าย/ขวาที่รูปจาน = ไปจานถัดไป/ก่อนหน้าในหมวดเดียวกัน (2026-12-21 · ผู้ใช้: "ทำไมปัดไม่ได้เหมือนคลิป")
 *
 * แถบ scroll-snap แนวนอน หนึ่งสไลด์ต่อหนึ่งจาน (รูปเบลอเป็นฉากหลัง + จานกลม) — นิ้วลากได้เองโดยไม่ต้องมีไลบรารี
 * · เลื่อนหยุดที่สไลด์ใหม่ → `router.replace()` ไปหน้าจานนั้น (ไม่สร้างประวัติทีละจาน: ปุ่มย้อนกลับไปหน้าหมวดทีเดียว)
 *   ชื่อ/ราคา/ตัวเลือกข้างล่างมาจาก server ตามจานใหม่ · prefetch จานข้าง ๆ ไว้ก่อนให้เปลี่ยนไว
 * · ใช้ `key={itemId}` จากหน้า → เปลี่ยนจาน = mount ใหม่ แล้วตั้งตำแหน่งก่อนวาด (ไม่กระพริบ)
 * · ไม่มีรายการขายได้/ไม่มีรูป = วงกลมเทาแทน · จานเดียวในหมวด = ไม่มีจุดบอกตำแหน่ง
 */
export function DishSwiper({
  dishes,
  currentId,
  tableCode,
}: {
  /** `cutout` = รูปตัดพื้นหลังแล้ว (`MenuImage.isCutout`) → จานลอย ไม่ครอปวงกลม · ฉากหลังเป็นสีเรียบ */
  dishes: { id: string; name: string; imageUrl: string | null; cutout: boolean }[];
  currentId: string;
  tableCode: string;
}) {
  const { t } = useT();
  const router = useRouter();
  const strip = useRef<HTMLDivElement>(null);
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const index = Math.max(0, dishes.findIndex((dish) => dish.id === currentId));
  const [active, setActive] = useState(index);
  const href = (id: string) => `/t/${tableCode}/item/${id}`;

  // วางสไลด์ของจานนี้ไว้กลางก่อนเบราว์เซอร์วาดภาพแรก
  useLayoutEffect(() => {
    const el = strip.current;
    if (el) {
      el.scrollLeft = index * el.clientWidth;
    }
  }, [index]);

  useEffect(() => {
    for (const neighbour of [dishes[index - 1], dishes[index + 1]]) {
      if (neighbour) {
        router.prefetch(href(neighbour.id));
      }
    }
    return () => {
      if (settle.current) clearTimeout(settle.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- href สร้างจาก tableCode ที่คงที่ตลอดหน้า
  }, [dishes, index, router, tableCode]);

  function onScroll() {
    const el = strip.current;
    if (!el) return;
    const at = Math.round(el.scrollLeft / el.clientWidth);
    setActive(at);
    // ไม่ใช้ `scrollend` (Safari รุ่นเก่ายังไม่มี) — รอให้นิ่ง 140ms แล้วค่อยเปลี่ยนจาน
    if (settle.current) clearTimeout(settle.current);
    settle.current = setTimeout(() => {
      const target = dishes[Math.round(el.scrollLeft / el.clientWidth)];
      if (target && target.id !== currentId) {
        router.replace(href(target.id), { scroll: false });
      }
    }, 140);
  }

  function goTo(at: number) {
    const el = strip.current;
    el?.scrollTo({ left: at * el.clientWidth, behavior: "smooth" });
  }

  return (
    <div className="relative h-full w-full">
      <div
        ref={strip}
        onScroll={onScroll}
        className="flex h-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {dishes.map((dish, at) => (
          <div
            key={dish.id}
            className="relative flex h-full w-full flex-none snap-center snap-always items-center justify-center overflow-hidden"
            aria-hidden={at !== active}
          >
            {dish.imageUrl && dish.cutout ? (
              <>
                {/* จานลอยบนพื้นเรียบ + เงาตามรูปจานจริง (ไม่ใช่กล่อง) — แบบคลิปตัวอย่างของผู้ใช้ */}
                <div aria-hidden className="dish-hero-bg absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,#ffffff_0%,#eef0f3_60%,#e4e7ec_100%)]" />
                <div className="dish-plate relative mt-2 size-[236px]">
                  <FloatingDish src={dish.imageUrl} alt={dish.name} sizes="236px" priority={at === index} shadow="lg" />
                </div>
              </>
            ) : dish.imageUrl ? (
              <>
                <div aria-hidden className="dish-hero-bg absolute inset-0">
                  <Image src={dish.imageUrl} alt="" fill sizes="448px" className="scale-125 object-cover opacity-50 blur-2xl" />
                </div>
                <div className="dish-plate relative mt-2 size-[210px] overflow-hidden rounded-full shadow-[0_22px_40px_-12px_rgba(0,0,0,0.45)] ring-4 ring-white/80">
                  <Image src={dish.imageUrl} alt={dish.name} fill sizes="210px" className="object-cover" priority={at === index} />
                </div>
              </>
            ) : (
              <div className="dish-plate mt-2 size-[210px] rounded-full bg-neutral-200" />
            )}
          </div>
        ))}
      </div>

      {dishes.length > 1 ? (
        <div className="absolute inset-x-0 bottom-12 flex flex-col items-center gap-1.5">
          <div className="flex items-center gap-1.5">
            {dishes.map((dish, at) => (
              <button
                key={dish.id}
                type="button"
                onClick={() => goTo(at)}
                aria-label={dish.name}
                aria-current={at === active ? "true" : undefined}
                className={`h-1.5 rounded-full transition-all ${at === active ? "w-5 bg-neutral-900" : "w-1.5 bg-neutral-900/30"}`}
              />
            ))}
          </div>
          <p className="text-[11px] font-medium text-neutral-600">{t("customer.dish.swipeHint")}</p>
        </div>
      ) : null}
    </div>
  );
}
