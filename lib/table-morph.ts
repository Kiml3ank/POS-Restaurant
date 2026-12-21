/**
 * โต๊ะบนผัง ↔ จอโต๊ะ "ขยาย/หด" (React `<ViewTransition share>` · CSS `.table-morph` ใน globals.css · 2026-12-21)
 *
 * เล่น **เฉพาะ** การเดินที่ติดชนิด `table-open` (แตะโต๊ะบนผัง) / `table-close` (ปุ่ม "← Sơ đồ bàn")
 * — จอโต๊ะเปลี่ยน URL ทุกครั้งที่กดหมวดเมนู ถ้าไม่กรอง พื้นที่ทำงานจะกระพริบจางทุกคลิก
 */
export const TABLE_MORPH = { "table-open": "table-morph", "table-close": "table-morph", default: "none" } as const;
