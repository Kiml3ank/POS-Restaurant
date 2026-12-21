import { redirect } from "next/navigation";

/**
 * หน้าแรกของระบบ = จอพนักงาน (POS) แบบเดียวกับ POS ทั่วไป
 * (เดิมเป็นหน้า index สำหรับ dev — ผู้ใช้สั่งเปลี่ยน 2026-12-21)
 *
 * ใช้ redirect ชั่วคราว (307) ไม่ใช่ permanentRedirect — เบราว์เซอร์จะไม่จำ เปลี่ยนใจทีหลังได้
 * /pos ยังไม่ล็อกอิน → proxy ส่งต่อไปหน้าตั้งเครื่อง/ล็อกอินเอง
 */
export default function HomePage() {
  redirect("/pos");
}
