import type { Viewport } from "next";

import { BrandLogo } from "@/components/brand-logo";

/**
 * หน้าลูกค้าวาดเต็มจอถึงขอบล่างของ iPhone (`viewportFit: "cover"`) — แถบปุ่มล่างจึงต้องเว้น `env(safe-area-inset-bottom)` เอง
 * (2026-12-21 · ทดสอบบน iPhone: ปุ่ม "Thêm" อยู่ใต้แถบ home) · ตั้งเฉพาะกลุ่มลูกค้า ไม่แตะจอ POS/PWA
 * ค่าอื่นซ้ำกับ `app/layout.tsx` โดยตั้งใจ (ค่าที่ layout ลูกประกาศไม่ได้ผสานทีละช่องเสมอไป)
 */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
  themeColor: "#383838",
};

/**
 * Layout ของหน้าจอลูกค้า (มือถือ, เข้าจากการสแกน QR ที่โต๊ะ)
 *
 * ข้อจำกัดที่ต้องยึดตลอดในบทที่ 6-7: ลูกค้าใช้เน็ตมือถือที่อาจอ่อนมาก
 * หน้านี้จึงต้องเป็น React Server Component ให้มากที่สุด และดันเป็น client
 * component เฉพาะจุดที่ต้อง interactive จริง ๆ เท่านั้น
 */
export default function CustomerLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col">
      {/* หน้าเปิดโลโก้ (2026-12-21 · ผู้ใช้: "สแกน QR แล้วเห็นโลโก้ก่อน แล้วค่อยเข้าเมนู") — CSS ล้วน ไม่รอ JS
          อยู่ใน layout จึงเล่น **ครั้งเดียวต่อการโหลดหน้าเต็ม** (สแกน/รีเฟรช) · เปลี่ยนหน้าภายในแอปไม่เล่นซ้ำ · `.customer-splash` ใน globals.css */}
      <div aria-hidden className="customer-splash">
        <BrandLogo className="customer-splash-logo w-56" />
      </div>
      {children}
    </div>
  );
}
