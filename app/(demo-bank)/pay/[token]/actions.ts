"use server";

import { redirect } from "next/navigation";

import type { MessageKey } from "@/lib/i18n/vi";
import { payDemoRequest } from "@/lib/server/demo-bank";

/**
 * ลูกค้ากด "จ่าย" บนหน้าธนาคารสาธิต — token มาจาก URL ของหน้า (ผูกไว้ด้วย `.bind`) ไม่ใช่ช่องในฟอร์ม
 * สำเร็จ → โหลดหน้าเดิม (หน้านั้นแสดง "จ่ายสำเร็จ" จากสถานะในฐาน) · ล้ม → คืนคีย์ให้หน้าแปล
 */
export async function payDemoAction(token: string): Promise<{ errorKey: MessageKey | null }> {
  const result = await payDemoRequest(String(token ?? ""));

  if (!result.ok) {
    return { errorKey: result.errorKey };
  }

  redirect(`/pay/${encodeURIComponent(token)}`);
}
