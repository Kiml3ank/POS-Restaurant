import Image from "next/image";

/**
 * โลโก้ร้าน LAORUM POS (ผู้ใช้ส่งมา 2026-12-09) — หมึกสีถ่านบนพื้นโปร่ง · สร้างจาก `scripts/app-icon/brand-logo.ts`
 * จอครัว (`.kds-skin` พื้นเข้ม) กลับสีเป็นหมึกขาวด้วย `.brand-logo` ใน globals.css
 * ชื่อแบรนด์เป็นค่าคงที่ ไม่แปลตามภาษา
 */
export function BrandLogo({ className = "" }: { className?: string }) {
  return (
    <Image
      src="/brand/laorum-logo.png"
      alt="LAORUM POS"
      width={1200}
      height={501}
      priority
      className={`brand-logo h-auto ${className}`}
    />
  );
}
