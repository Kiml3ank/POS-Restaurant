/**
 * ที่อยู่ที่ QR ของโต๊ะพาลูกค้าไป — `https://<โดเมนร้าน>/t/<tableCode>`
 *
 * ไม่มี `server-only` เพราะเป็นฟังก์ชันบริสุทธิ์ที่ smoke เรียกตรงได้
 * · **รูปแบบ `/t/<code>` ห้ามเปลี่ยน** — QR ที่พิมพ์ติดโต๊ะไปแล้วชี้มาที่นี่ (ไม่มี locale ใน URL ด้วยเหตุผลเดียวกัน)
 */
export function customerTableUrl(origin: string, tableCode: string): string {
  return `${origin.replace(/\/+$/, "")}/t/${tableCode}`;
}
