"use server";

import { redirect } from "next/navigation";

import type { MessageKey } from "@/lib/i18n/vi";
import { startBillPayment } from "@/lib/server/bill-qr";

/**
 * ลูกค้ากด "จ่าย" บนหน้าสถานะบิล — code มาจาก URL (`.bind`) · สำเร็จ → หน้า DemoPay ของยอดปัจจุบัน
 * ล้ม → คืนคีย์ให้หน้าแปล (บิลปิดไปแล้ว · แคชเชียร์ที่พิมพ์ใบรับเงินไม่ได้แล้ว ฯลฯ)
 */
export async function startBillPaymentAction(code: string): Promise<{ errorKey: MessageKey | null }> {
  const result = await startBillPayment(String(code ?? ""));

  if (!result.ok) {
    return { errorKey: result.errorKey };
  }

  redirect(`/pay/${encodeURIComponent(result.token)}`);
}
