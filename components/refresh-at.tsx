"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * โหลดหน้าใหม่ครั้งเดียวเมื่อถึงเวลาที่โปรของร้านเริ่ม/จบ (spec โปรโมชัน §6.4)
 *
 * ตอน 17:00 ไม่มี event อะไรเกิดขึ้น (ราคาคิดตอน render) — จอที่เปิดค้างจึงต้องตั้งเวลาเอง
 * ค่ามาจาก `nextPromotionChangeAt()` (ISO string · null = ไม่ตั้ง) · เผื่อ 2 วินาทีให้พ้นขอบนาที
 * แท็บที่มองไม่เห็นตอนถึงเวลา = รอจนกลับมามองเห็นแล้วค่อยโหลด · ไม่ใช่ WebSocket ไม่ใช่ polling
 */
export function RefreshAt({ at }: { at: string | null }) {
  const router = useRouter();

  useEffect(() => {
    if (!at) {
      return;
    }

    let due = false;

    const fire = () => {
      if (document.visibilityState === "visible") {
        due = false;
        router.refresh();
      } else {
        due = true;
      }
    };

    const onVisible = () => {
      if (due && document.visibilityState === "visible") {
        fire();
      }
    };

    const timer = window.setTimeout(fire, Math.max(0, new Date(at).getTime() - Date.now() + 2_000));
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [at, router]);

  return null;
}
