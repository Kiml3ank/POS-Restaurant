import type { ReactNode } from "react";

/** ความเข้มของโต๊ะบนผัง — ว่าง (เส้นโครง) · มีลูกค้า (ทึบอ่อน) · ต้องรีบไป (ถ่านทึบ) */
export type TableTone = "free" | "busy" | "alert";

type TableForm = "round" | "square" | "long";

/** โต๊ะยาววาดเก้าอี้ได้ฝั่งละเท่านี้ — เกินแล้วเก้าอี้เบียดกันจนอ่านไม่ออก (จำนวนที่นั่งจริงเขียนเป็นตัวเลขใต้โต๊ะ) */
const MAX_CHAIRS_PER_SIDE = 4;

/**
 * รูปโต๊ะกับตำแหน่งเก้าอี้จากจำนวนที่นั่ง
 *
 * ถึง 2 ที่ = โต๊ะกลมเล็ก · 3-4 ที่ = โต๊ะสี่เหลี่ยมจัตุรัส เก้าอี้ล้อมสี่ด้าน · 5 ที่ขึ้นไป = โต๊ะยาว เก้าอี้สองฝั่ง
 */
function tableLayout(seats: number): {
  form: TableForm;
  top: number;
  bottom: number;
  left: number;
  right: number;
} {
  if (seats <= 2) {
    return { form: "round", top: seats >= 1 ? 1 : 0, bottom: seats >= 2 ? 1 : 0, left: 0, right: 0 };
  }

  if (seats <= 4) {
    return { form: "square", top: 1, bottom: 1, left: 1, right: seats === 4 ? 1 : 0 };
  }

  return {
    form: "long",
    top: Math.min(Math.ceil(seats / 2), MAX_CHAIRS_PER_SIDE),
    bottom: Math.min(Math.floor(seats / 2), MAX_CHAIRS_PER_SIDE),
    left: 0,
    right: 0,
  };
}

function Chairs({ count, side = false }: { count: number; side?: boolean }) {
  return (
    <span className={side ? "table-chairs table-chairs-side" : "table-chairs"} aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <span key={index} className="table-chair" />
      ))}
    </span>
  );
}

/**
 * โต๊ะหนึ่งตัวบนผังโต๊ะ — หน้าโต๊ะ + เก้าอี้ตามจำนวนที่นั่ง
 *
 * เป็นรูปล้วน ๆ ไม่รู้เรื่องบิล: หน้าที่เรียกเป็นคนตัดสิน `tone` และใส่ข้อความบนหน้าโต๊ะผ่าน `children`
 * หน้าตาอยู่ที่ `globals.css` (`.table-shape`) · ใช้ `<span>` ทั้งหมดเพราะถูกวางในลิงก์
 */
export function TableShape({
  seats,
  tone,
  corners,
  children,
}: {
  seats: number;
  tone: TableTone;
  /** ของที่ปักบนหน้าโต๊ะ (2026-12-21) — start = เวลานั่ง (ชิดล่างกลาง) · end = ป้ายเร่งมุมบนขวา (พร้อมเสิร์ฟ/เรียกเช็คบิล) */
  corners?: { start?: ReactNode; end?: ReactNode };
  children: ReactNode;
}) {
  const layout = tableLayout(seats);

  return (
    <span className="table-shape" data-form={layout.form} data-tone={tone}>
      {/* แถวเก้าอี้บน/ล่างวาดเสมอแม้ไม่มีเก้าอี้ — หน้าโต๊ะทุกตัวในแถวเดียวกันจะได้อยู่ระดับเดียวกัน */}
      <Chairs count={layout.top} />
      <span className="table-body">
        {layout.form === "square" ? <Chairs count={layout.left} side /> : null}
        <span className="table-top">
          {corners?.start ? <span className="table-corner-start">{corners.start}</span> : null}
          {children}
          {corners?.end ? <span className="table-corner-end">{corners.end}</span> : null}
        </span>
        {layout.form === "square" ? <Chairs count={layout.right} side /> : null}
      </span>
      <Chairs count={layout.bottom} />
    </span>
  );
}
