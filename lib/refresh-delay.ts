/**
 * อีกกี่มิลลิวินาทีถึงเวลาที่โปรเปลี่ยน — คิดบน server ตอน render แล้วส่งให้ `<RefreshAt delayMs>`
 * (ไม่ส่งเวลาปลายทาง เพราะนาฬิกาเครื่องลูกค้าคลาดจาก server ได้ — ดูคอมเมนต์ใน components/refresh-at.tsx)
 * แยกไฟล์เพราะไฟล์ "use client" ส่งฟังก์ชันให้ server component เรียกไม่ได้
 */
export function refreshDelay(next: Date | null, now: number = Date.now()): number | null {
  return next ? next.getTime() - now : null;
}
