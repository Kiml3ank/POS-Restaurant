import { networkInterfaces } from "node:os";

import type { NextConfig } from "next";

/**
 * IPv4 ทุกตัวของเครื่องนี้เอง (อ่านตอนสตาร์ท dev) — ให้มือถือในวง LAN เปิดผ่าน `http://<IP>:3000` ได้เต็มที่
 *
 * Next.js 16 บล็อก resource ของ dev (`/_next/webpack-hmr`) จาก origin ที่ไม่ใช่ `localhost` เป็นค่าตั้งต้น
 * → เปิดจากมือถือ/สแกน QR แล้ว console ขึ้น `WebSocket … failed` วนไม่หยุด (เจอ 2026-09-25)
 * ใช้เฉพาะ `next dev` · อนุญาตแค่ที่อยู่ของเครื่องตัวเอง · เปลี่ยนเครือข่ายแล้วรีสตาร์ท dev ก็ได้ IP ใหม่เอง
 */
function localIpv4Addresses(): string[] {
  return Object.values(networkInterfaces())
    .flat()
    .filter((net) => net !== undefined && net.family === "IPv4" && !net.internal)
    .map((net) => net!.address);
}

const nextConfig: NextConfig = {
  allowedDevOrigins: localIpv4Addresses(),
  images: {
    /**
     * รูปเมนู (MenuItem.imageUrl) — ตอน dev ยังไม่มีที่เก็บรูปเป็นเรื่องเป็นราว
     * จึงเปิดกว้างไว้ให้ทดลองวาง URL รูปจากที่ไหนก็ได้ก่อน
     *
     * ก่อน deploy จริง (บทที่ 16) ต้องแคบ hostname ให้เหลือเฉพาะ bucket/CDN
     * ของร้านเท่านั้น ไม่งั้นเท่ากับเปิดให้คนอื่นใช้ image optimizer ของเราฟรี
     */
    remotePatterns: [{ protocol: "https", hostname: "**" }],
  },
};

export default nextConfig;
