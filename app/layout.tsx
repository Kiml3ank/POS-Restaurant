import type { Metadata, Viewport } from "next";

import "./fonts.css";
import "./globals.css";

import { I18nProvider } from "@/components/i18n-provider";
import { getLocale, getT } from "@/lib/server/locale";

/**
 * ฟอนต์ของทั้งระบบ = **Noto Sans Lao** (+ Noto Sans แบกตัวเวียดนาม) — @font-face อยู่ที่ app/fonts.css
 * ไฟล์ woff2 self-host ใน public/fonts · **ไม่ใช้ next/font/google** (Turbopack บนเครื่อง dev โหลดจาก Google ไม่ได้
 * แล้วตกไปฟอนต์ระบบแบบเงียบ — เหตุผลเต็มอยู่หัว app/fonts.css)
 */

/** ชื่อบนแท็บเบราว์เซอร์ก็เป็น "กรอบ" ที่ต้องเปลี่ยนตามปุ่มภาษา ไม่ใช่ค่าคงที่ */
export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();

  return {
    title: t("app.title"),
    description: t("app.description"),
    // คู่กับ translate="no" ที่ <html> — ดูเหตุผลที่ RootLayout
    other: { google: "notranslate" },
    // iPhone "Add to Home Screen" → เปิดเต็มจอแบบแอป (Android/Chrome อ่านจาก app/manifest.ts)
    appleWebApp: { capable: true, title: "LAORUM", statusBarStyle: "default" },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // จอ POS และ KDS เป็นหน้าจอสัมผัสที่ไม่ควร zoom ตามนิ้วโดยไม่ตั้งใจ
  maximumScale: 1,
  // สีแถบสถานะของแอปที่ติดตั้ง (คู่กับ theme_color ใน app/manifest.ts)
  themeColor: "#383838",
};

/**
 * เป็น async เพราะต้องอ่าน cookie ภาษา — `lang` ของ <html> ต้องตรงกับภาษาที่
 * แสดงจริง ไม่งั้น screen reader อ่านผิดภาษาและเบราว์เซอร์เสนอแปลหน้าผิด ๆ
 *
 * I18nProvider ครอบที่นี่ที่เดียว จึงครบทั้งสี่จอโดยไม่ต้องไปแปะทีละ route group
 *
 * **`translate="no"` ห้ามลบ** — มือถือที่ตั้งภาษาอื่น (เช่นไทย) ให้ Chrome/Google Translate แปลหน้าเองอัตโนมัติ
 * ตัวแปลแทนข้อความด้วย <font> ของมันเอง แล้ว React พังตอนอัปเดตหน้า (`removeChild … not a child`) →
 * ลูกค้าโต๊ะนั้นใส่ตะกร้า/ส่งออร์เดอร์ไม่ได้ ขณะที่โต๊ะอื่นปกติ (เจอจริง 2026-09-25 · log มี `lang="th"` +
 * `translated-ltr`) · ภาษาของแอปเปลี่ยนด้วยปุ่ม vi/en เท่านั้น
 */
export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const locale = await getLocale();

  return (
    <html lang={locale} translate="no">
      <body className="min-h-dvh bg-neutral-50 text-neutral-900 antialiased">
        <I18nProvider locale={locale}>{children}</I18nProvider>
      </body>
    </html>
  );
}
