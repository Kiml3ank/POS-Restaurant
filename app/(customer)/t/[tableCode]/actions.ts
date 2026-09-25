"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import { addToCart, placeOrder, setCartLineQuantity } from "@/lib/server/cart";
import {
  acceptGuestTracking,
  currentGuestDeviceId,
  declineGuestTracking,
  forgetGuestDevice,
} from "@/lib/server/guest-device";
import { openServiceSession, resolveCustomerContext } from "@/lib/server/service-session";

import { formError, type FormState } from "@/lib/form-state";

/**
 * Server Action ของหน้าจอลูกค้า (บทที่ 5 + 7)
 *
 * ข้อควรระวังที่ docs ของ Next.js เตือนไว้: Server Action ถูกยิงตรงด้วย POST
 * ได้โดยไม่ผ่าน UI ของเรา ทุกฟังก์ชันในไฟล์นี้จึงต้องตรวจสิทธิ์เองทุกครั้ง
 * ที่นี่ "สิทธิ์" ของลูกค้าคือ cookie ที่ชี้ไป ServiceSession ที่ยังเปิดอยู่ของโต๊ะนั้น
 * — ตรวจจาก resolveCustomerContext() ทุกฟังก์ชัน ไม่มีข้อยกเว้น
 */

/** เปิด (หรือเข้าร่วม) รอบโต๊ะ แล้ว set cookie ให้เครื่องลูกค้า */
export async function openTableSessionAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const tableCode = String(formData.get("tableCode") ?? "");
  const pax = Number.parseInt(String(formData.get("pax") ?? "1"), 10);

  if (!tableCode) {
    return { status: "error", messageKey: "error.table_code_not_found" };
  }

  if (!Number.isFinite(pax) || pax < 1 || pax > 20) {
    return { status: "error", messageKey: "error.pax_range_20" };
  }

  const session = await openServiceSession(tableCode, pax);

  if (!session) {
    return { status: "error", messageKey: "error.table_not_available" };
  }

  // redirect โยน control-flow exception ของ framework โค้ดหลังบรรทัดนี้จะไม่ทำงาน
  redirect(`/t/${tableCode}`);
}

/** ใส่เมนู (พร้อมตัวเลือกที่เลือกไว้) ลงตะกร้าของรอบโต๊ะ */
export async function addToCartAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const tableCode = String(formData.get("tableCode") ?? "");
  const context = await resolveCustomerContext(tableCode);

  if (!context?.session) {
    return { status: "error", messageKey: "error.customer_session_expired" };
  }

  const result = await addToCart({
    serviceSessionId: context.session.id,
    branchId: context.branch.id,
    /**
     * โต๊ะของ **รอบขาย** ไม่ใช่โต๊ะที่สแกน QR มา
     *
     * ต่างกันจริงหลังพนักงานย้าย/รวมโต๊ะ — ถ้าใช้โต๊ะที่สแกน ออร์เดอร์จะชี้โต๊ะเดิม
     * ทั้งที่รอบอยู่โต๊ะใหม่ แล้วตั๋วครัวกับใบเสร็จจะเรียกชื่อโต๊ะผิด
     */
    tableId: context.session.salePointId,
    timezone: context.branch.timezone,
    menuItemId: String(formData.get("menuItemId") ?? ""),
    quantity: Number.parseInt(String(formData.get("quantity") ?? "1"), 10),
    // ช่องตัวเลือกทุกช่องใช้ name="modifierId" เหมือนกันหมด ทั้ง radio และ checkbox
    // จึงอ่านด้วย getAll() ครั้งเดียวได้ทุกกลุ่ม
    modifierIds: formData.getAll("modifierId").map(String),
    note: formData.get("note") ? String(formData.get("note")) : null,
  });

  if (!result.ok) {
    return formError(result);
  }

  redirect(`/t/${tableCode}`);
}

/** เพิ่ม/ลดจำนวนในตะกร้า — ส่ง quantity = 0 เพื่อลบบรรทัดนั้นทิ้ง */
export async function setCartLineQuantityAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const tableCode = String(formData.get("tableCode") ?? "");
  const context = await resolveCustomerContext(tableCode);

  if (!context?.session) {
    return { status: "error", messageKey: "error.customer_session_expired" };
  }

  const result = await setCartLineQuantity(
    context.session.id,
    String(formData.get("orderItemId") ?? ""),
    Number.parseInt(String(formData.get("quantity") ?? "0"), 10),
  );

  if (!result.ok) {
    return formError(result);
  }

  // อยู่หน้าตะกร้าต่อ แค่ให้ router ดึงข้อมูลใหม่มาแสดง
  refresh();

  return { status: "success", messageKey: "msg.cart_updated" };
}

/**
 * ส่งออร์เดอร์เข้าครัว
 *
 * กันกดซ้ำสองชั้น: ชั้นบนคือปุ่มที่ disable ตัวเองทันทีด้วย useFormStatus
 * (กัน "กดรัว" ซึ่งเป็นเคสที่เจอบ่อยที่สุด) ชั้นล่างคือ conditional update
 * ที่ status ต้องเป็น DRAFT ใน placeOrder() ซึ่งเป็นชั้นที่เชื่อถือได้จริง
 * เพราะกันได้แม้ POST จะถูกยิงตรงเข้ามาโดยไม่ผ่านหน้าจอของเรา
 */
export async function placeOrderAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const tableCode = String(formData.get("tableCode") ?? "");
  const context = await resolveCustomerContext(tableCode);

  if (!context?.session) {
    return { status: "error", messageKey: "error.customer_session_expired" };
  }

  // ผูกเครื่องเฉพาะเมื่อลูกค้ายินยอมกับเชนนี้แล้ว (ขั้นที่ 4) — ไม่ยินยอม = null = ไม่บันทึกอะไร
  const result = await placeOrder(context.session.id, {
    customerDeviceId: await currentGuestDeviceId(context.branch.tenantId),
  });

  if (!result.ok) {
    return formError(result);
  }

  redirect(`/t/${tableCode}/orders`);
}

/**
 * ความยินยอมให้จำเครื่อง (ขั้นที่ 4 · opt-in) — สามปุ่มบนหน้าลูกค้า
 *
 * ตรวจ `resolveCustomerContext()` ก่อนเสมอ (กฎของไฟล์นี้) เพื่อรู้ว่ากำลังยินยอมกับ "เชนไหน"
 * จากโต๊ะที่สแกนจริง — ไม่รับ tenantId จากฟอร์ม · ไม่ต้องมีรอบโต๊ะเปิดอยู่ก็ตอบได้
 */
async function guestTenantId(formData: FormData): Promise<string | null> {
  const context = await resolveCustomerContext(String(formData.get("tableCode") ?? ""));
  return context?.branch.tenantId ?? null;
}

export async function acceptGuestAction(formData: FormData): Promise<void> {
  const tenantId = await guestTenantId(formData);

  if (tenantId) {
    await acceptGuestTracking(tenantId);
    refresh();
  }
}

export async function declineGuestAction(formData: FormData): Promise<void> {
  const tenantId = await guestTenantId(formData);

  if (tenantId) {
    await declineGuestTracking(tenantId);
    refresh();
  }
}

export async function forgetGuestAction(formData: FormData): Promise<void> {
  const tenantId = await guestTenantId(formData);

  if (tenantId) {
    await forgetGuestDevice(tenantId);
    refresh();
  }
}
