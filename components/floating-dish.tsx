import Image from "next/image";

/**
 * จานตัดพื้นหลังแบบ "ลอย" + เงาวงรีบนพื้น (2026-12-21)
 *
 * **ห้ามใช้ `filter: drop-shadow()` กับรูปเอง** — Safari บน iPhone วาดชั้นของรูปที่หมุน/มีแอนิเมชันออกมาเป็น
 * กรอบสี่เหลี่ยมจาง ๆ รอบจาน (ผู้ใช้เห็นบนหน้าต้อนรับ · Chrome ไม่เป็น) → เงาเป็นวงรีเบลอแยกชิ้นอยู่ใต้รูปแทน
 * · กล่องแม่ต้องมีขนาด (relative + size) เพราะใช้ `fill`
 */
export function FloatingDish({
  src,
  alt,
  sizes,
  priority = false,
  shadow = "md",
}: {
  src: string;
  alt: string;
  sizes: string;
  priority?: boolean;
  shadow?: "sm" | "md" | "lg";
}) {
  const shade = { sm: "bottom-[2%] h-[12%] bg-black/20 blur-[4px]", md: "bottom-[1%] h-[14%] bg-black/22 blur-[8px]", lg: "-bottom-[2%] h-[15%] bg-black/25 blur-[12px]" }[shadow];
  return (
    <>
      <span aria-hidden className={`absolute inset-x-[14%] rounded-[50%] ${shade}`} />
      <Image src={src} alt={alt} fill sizes={sizes} priority={priority} className="relative object-contain" />
    </>
  );
}
