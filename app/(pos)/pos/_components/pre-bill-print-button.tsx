"use client";

/**
 * ปุ่มพิมพ์ "Phiếu tạm tính" (2026-11-08) — ใบพร้อม QR สถานะบิลอยู่ใน BillScreen (`print:flex`) เสมอ
 * ปุ่มนี้แค่สั่งพิมพ์ ไม่นับครั้ง (ไม่ใช่ใบเสร็จ — **ห้ามก๊อป `receipt-print-button.tsx`** ที่นับลง AuditLog)
 */
export function PreBillPrintButton({ label }: { label: string }) {
  return (
    <button type="button" onClick={() => window.print()} className="btn btn-secondary h-10 whitespace-nowrap text-[14px]">
      {label}
    </button>
  );
}
