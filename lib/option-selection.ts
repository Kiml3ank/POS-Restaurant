/**
 * กติกาเลือกตัวเลือกของเมนู (ModifierGroup) บนจอ — ใช้ร่วมจอลูกค้า (QR) และจอ POS ผ่าน `components/item-options-form.tsx`
 *
 * แยกออกมาจากคอมโพเนนต์ (2026-12-21) เพื่อทดสอบได้ใน `smoke:menu` · ฝั่ง server ตรวจกติกาเดียวกันซ้ำใน `addToCart()` เสมอ
 * — ที่นี่แค่ทำให้จอบอกได้ก่อนกด ไม่ใช่ด่านจริง · กติกามาจาก required/minSelect/maxSelect ใน DB ล้วน (ไม่ hardcode ชื่อกลุ่ม)
 * · เงินเป็นจำนวนเต็มบวกลบกันตรง ๆ (ไม่มี float)
 */
export type SelectableGroup = {
  id: string;
  required: boolean;
  minSelect: number;
  maxSelect: number;
  modifiers: { id: string; priceDelta: number }[];
};

/** จำนวนขั้นต่ำที่ต้องเลือก — กลุ่ม required ที่ตั้ง minSelect = 0 ไว้ ถือว่าต้องเลือกอย่างน้อย 1 (ตรงกับ addToCart()) */
export function groupMinimum(group: SelectableGroup): number {
  return group.required ? Math.max(group.minSelect, 1) : group.minSelect;
}

/** กดตัวเลือกหนึ่งตัว: เพดาน 1 = ทับของเดิม (radio) · กดซ้ำ = เอาออก · ครบเพดานแล้ว = ไม่เปลี่ยน */
export function toggleOption(group: SelectableGroup, picked: string[], modifierId: string): string[] {
  if (group.maxSelect === 1) {
    return [modifierId];
  }

  if (picked.includes(modifierId)) {
    return picked.filter((id) => id !== modifierId);
  }

  return picked.length >= group.maxSelect ? picked : [...picked, modifierId];
}

/** กลุ่มที่ยังเลือกไม่ครบ เรียงตามลำดับบนจอ — `need` = ต้องเลือกเพิ่มอีกกี่ตัว */
export function missingGroups(
  groups: SelectableGroup[],
  selected: Record<string, string[]>,
): { id: string; need: number }[] {
  return groups
    .map((group) => ({ id: group.id, need: groupMinimum(group) - (selected[group.id] ?? []).length }))
    .filter((entry) => entry.need > 0);
}

/** ราคาส่วนต่างรวมของตัวเลือกที่เลือก (ต่อหนึ่งชิ้น) — นับเฉพาะ id ที่เป็นของกลุ่มนั้นจริง */
export function optionsTotal(groups: SelectableGroup[], selected: Record<string, string[]>): number {
  return groups.reduce((sum, group) => {
    const picked = selected[group.id] ?? [];

    return sum + group.modifiers.filter((modifier) => picked.includes(modifier.id)).reduce((s, m) => s + m.priceDelta, 0);
  }, 0);
}
