import type { MetadataRoute } from "next";

/**
 * ติดตั้งเป็นแอปบนเครื่อง (PWA) — ไอคอน "LAORUM POS" เดียว (ชื่อ+โลโก้ผู้ใช้สั่ง 2026-12-09) เปิดหน้าล็อกอิน POS (ผู้ใช้สั่ง 2026-11-10)
 *
 * - Android/Windows Chrome: เมนู → "Install app" · iPhone Safari: Share → "Add to Home Screen" (ใช้ app/apple-icon.png)
 * - **หน้าต่างแอปไม่มีแถบที่อยู่ต้องเป็น HTTPS หรือ localhost** — เปิดผ่าน `http://<IP LAN>:3000` Chrome
 *   ได้แค่ทางลัดที่เปิดเป็นแท็บธรรมดา (deploy จริง/Cloudflare tunnel เป็น HTTPS จึงได้แอปเต็มจอ)
 * - `scope: "/"` ให้กดไปหน้าครัว/หลังร้านจากในแอปแล้วยังอยู่ในหน้าต่างแอป (ไม่เด้งออกไปเบราว์เซอร์)
 * - ไม่มี service worker โดยตั้งใจ — POS ต้องต่อเน็ตอยู่แล้ว (ข้อมูลบิลสดจาก server) แคชหน้าออฟไลน์จะโชว์บิลเก่าที่ผิด
 * - ไอคอนสร้างจากโลโก้ `scripts/app-icon/laorum-mark.png` ด้วย `npm run icons`
 * - ชื่อแอปเป็นค่าคงที่ ไม่ตามปุ่มภาษา (ไอคอนบนเครื่องถูกตั้งชื่อครั้งเดียวตอนติดตั้ง)
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "LAORUM POS",
    short_name: "LAORUM",
    description: "LAORUM POS — staff login",
    start_url: "/pos/login",
    scope: "/",
    display: "standalone",
    // พื้นจอ (--color-page) ตอนแอปกำลังเปิด · สีแถบสถานะ = ถ่าน (--color-accent)
    background_color: "#F1F0EE",
    theme_color: "#383838",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      // พื้นเต็มกรอบ + ของอยู่ใน safe zone แล้ว ใช้ไฟล์เดียวกันเป็น maskable ได้ (Android ตัดเป็นวงกลม/มุมมน)
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
