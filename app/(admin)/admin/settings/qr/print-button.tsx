"use client";

/**
 * ปุ่มพิมพ์แผ่น QR — แค่เรียก `window.print()` ไม่นับจำนวนครั้ง
 *
 * ต่างจาก `receipt-print-button.tsx` ที่ห้ามก๊อป (ตัวนั้นนับการพิมพ์ใบเสร็จลง AuditLog)
 * แผ่น QR ไม่ใช่เอกสารการเงิน พิมพ์กี่ครั้งก็ไม่ต้องนับ
 */
export function PrintSheetButton({ label }: { label: string }) {
  return (
    <button type="button" onClick={() => window.print()} className="btn btn-primary h-10 text-[14px]">
      {label}
    </button>
  );
}
