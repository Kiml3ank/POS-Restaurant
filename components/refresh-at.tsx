"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * โหลดหน้าใหม่ครั้งเดียวเมื่อถึงเวลาที่โปรของร้านเริ่ม/จบ (spec โปรโมชัน §6.4)
 *
 * ตอน 17:00 ไม่มี event อะไรเกิดขึ้น (ราคาคิดตอน render) — จอที่เปิดค้างจึงต้องตั้งเวลาเอง
 *
 * ── รับเป็น "อีกกี่มิลลิวินาที" ไม่ใช่เวลาปลายทาง (รีวิว 2026-09-29) ─────────────────
 * รุ่นแรกรับเวลาปลายทางแล้วลบด้วย `Date.now()` ของเครื่อง — มือถือที่นาฬิกาเร็วกว่า server แค่ไม่กี่วินาที
 * ยิงก่อน 17:00 ตามเวลา server ได้ `at` ค่าเดิมกลับมา effect ไม่รันซ้ำ แล้วไม่ตั้งเวลาใหม่อีกเลย
 * (วัดแล้ว: เครื่องเร็ว 60 วิ ป้ายโปรค้างหลังโปรจบ) · ค่า `delayMs` คิดจากนาฬิกา server ตอน render
 * และต่างกันทุก render → หลัง refresh ได้ค่าใหม่ → ตั้งเวลาใหม่เองเสมอ
 *
 * เผื่อ 2 วินาทีให้พ้นขอบนาที · แท็บที่มองไม่เห็นตอนถึงเวลา = รอจนกลับมามองเห็นแล้วค่อยโหลด · ไม่ใช่ WebSocket ไม่ใช่ polling
 */
export function RefreshAt({ delayMs }: { delayMs: number | null }) {
  const router = useRouter();

  useEffect(() => {
    if (delayMs === null) {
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

    const timer = window.setTimeout(fire, Math.max(0, delayMs) + 2_000);
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [delayMs, router]);

  return null;
}

