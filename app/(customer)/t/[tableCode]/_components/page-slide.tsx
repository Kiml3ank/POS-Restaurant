import { ViewTransition, type ReactNode } from "react";

/**
 * เลื่อนหน้าซ้าย/ขวาตอนเปลี่ยนหน้าในจอลูกค้า (2026-12-21 · ผู้ใช้ขอ "slide animation" ตามคลิปตัวอย่าง)
 *
 * ทิศมาจาก `transitionTypes` บน `<Link>`: เข้าลึก (เมนู → จาน/ตะกร้า/ที่สั่งแล้ว) = `nav-forward` · กลับ = `nav-back`
 * · ไม่มีชนิด (โหลดหน้าแรก · redirect หลัง Server Action) = ไม่เลื่อน · CSS อยู่ `app/globals.css` (`.nav-forward` / `.nav-back`)
 * · ต้องเปิด `experimental.viewTransition` ใน `next.config.ts` · เบราว์เซอร์ที่ไม่รองรับ = เปลี่ยนหน้าเฉย ๆ
 * · หัวจอ (`customer-header`) มีชื่อของตัวเอง → อยู่กับที่ ไม่เลื่อนตามเนื้อหา
 */
export function PageSlide({ children }: { children: ReactNode }) {
  return (
    <ViewTransition
      enter={{ "nav-forward": "nav-forward", "nav-back": "nav-back", default: "none" }}
      exit={{ "nav-forward": "nav-forward", "nav-back": "nav-back", default: "none" }}
      default="none"
    >
      <div className="flex flex-1 flex-col">{children}</div>
    </ViewTransition>
  );
}
