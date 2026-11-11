/**
 * "ธนาคารสาธิต" DemoPay (feedback อาจารย์ 2026-11-07 ข้อ 8) — หน้าที่มือถือลูกค้าเปิดเมื่อสแกน QR บนหน้าคิดเงิน
 *
 * route group แยกจากหน้าลูกค้า (`/t/...`) เพราะ **ไม่ต้องมีรอบโต๊ะ/cookie ใด ๆ** — token ใน URL คือสิทธิ์จ่าย
 * (proxy.ts ไม่ได้กั้น `/pay` โดยตั้งใจ) · หน้าตาเป็นแอปธนาคาร **สมมุติ** ชื่อ DemoPay
 * ห้ามใช้ชื่อ/โลโก้/สีของธนาคารจริง และไม่มีช่องรหัสผ่าน/PIN ใด ๆ (ไม่เก็บข้อมูลบัญชีจริงของใคร)
 */
export default function DemoBankLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-slate-50">{children}</div>;
}
