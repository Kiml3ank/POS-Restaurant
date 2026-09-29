import type { Metadata, Viewport } from "next";
import { Fraunces, Noto_Sans_Lao_Looped, Nunito } from "next/font/google";

import "./globals.css";

import { I18nProvider } from "@/components/i18n-provider";
import { getLocale, getT } from "@/lib/server/locale";

/**
 * ฟอนต์ของ design system "Organic" (2026-09-26 · แทน Archivo ของ "Modernist")
 *
 * - หัวเรื่อง/ตัวเลขใหญ่: **Fraunces** + แกน SOFT (serif หนามน) — ผู้ใช้ขอ Caprasimo แต่ Caprasimo
 *   **ไม่มี subset ภาษาเวียดนาม** (Google Fonts มีแค่ latin/latin-ext) สระ/วรรณยุกต์ ế ộ ữ จะตกไปฟอนต์ระบบกลางคำ
 * - ตัวอื่นทั้งหมด: **Nunito** (sans มน) — แทน Figtree ด้วยเหตุผลเดียวกัน
 * - ภาษาลาว: Noto Sans Lao Looped เป็นตัวสำรองท้ายสแตก (ระบบรองรับสกุล LAK · สาขาในลาวใช้ป้ายแบบมีห่วง)
 *
 * ⚠ `subsets` ต้องมี "vietnamese" — และ **subset vietnamese แบก ₫ (U+20AB)** ถอดแล้วสัญลักษณ์เงินตกไปฟอนต์ระบบ
 *
 * **กับดักที่ยังอยู่:** Next แทรกฟอนต์ fallback ที่ปรับ metric แล้ว (`local(Arial)`) ต่อท้าย var ที่มันสร้าง
 * ตัวนั้นกินกลีฟก่อนตัวถัดไปในสแตกเสมอ และ `adjustFontFallback: false` ไม่ได้ผลกับ Turbopack
 * → app/globals.css จึงเขียนชื่อฟอนต์ตรง ๆ ("Fraunces", "Nunito") ไม่ใช้ var(--font-xxx) ·
 * **ตรวจ @font-face ที่ emit จริงเสมอ ห้ามเชื่อ option**
 *
 * โหลดผ่าน next/font = self-host ไม่ยิงไปที่ fonts.googleapis.com ตอนรัน (เน็ตร้านอาจไม่เสถียร)
 * · class ของทั้งสามตัวต้องแปะที่ <html> ไม่งั้น @font-face ไม่ถูก emit
 */
const fraunces = Fraunces({
  subsets: ["latin", "vietnamese"],
  axes: ["SOFT"],
  variable: "--font-fraunces",
  display: "swap",
  adjustFontFallback: false,
});

const nunito = Nunito({
  subsets: ["latin", "vietnamese"],
  variable: "--font-nunito",
  display: "swap",
  adjustFontFallback: false,
});

const notoLao = Noto_Sans_Lao_Looped({
  subsets: ["lao"],
  variable: "--font-noto-lao",
  display: "swap",
  adjustFontFallback: false,
});

/** ชื่อบนแท็บเบราว์เซอร์ก็เป็น "กรอบ" ที่ต้องเปลี่ยนตามปุ่มภาษา ไม่ใช่ค่าคงที่ */
export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();

  return {
    title: t("app.title"),
    description: t("app.description"),
    // คู่กับ translate="no" ที่ <html> — ดูเหตุผลที่ RootLayout
    other: { google: "notranslate" },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // จอ POS และ KDS เป็นหน้าจอสัมผัสที่ไม่ควร zoom ตามนิ้วโดยไม่ตั้งใจ
  maximumScale: 1,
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
    <html lang={locale} translate="no" className={`${fraunces.variable} ${nunito.variable} ${notoLao.variable}`}>
      <body className="min-h-dvh bg-neutral-50 text-neutral-900 antialiased">
        <I18nProvider locale={locale}>{children}</I18nProvider>
      </body>
    </html>
  );
}
