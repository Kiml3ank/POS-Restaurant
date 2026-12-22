# lib/server — กฎของชั้นธุรกิจ

โหลดเมื่อทำงานในโฟลเดอร์นี้ · กฎทั้งระบบอยู่ที่ `CLAUDE.md` ราก · เหตุผลเต็มของแต่ละข้ออยู่ในคอมเมนต์ของไฟล์นั้นและใน `archive/report/`

## ทั่วไป

- ไฟล์ที่ต้องทดสอบจาก smoke ได้ **ห้ามแตะ `cookies()`** — แยกเป็นคู่: ตัวที่แตะ cookie (บาง ๆ) กับตัวตรรกะที่เรียกตรงได้
  (`staff-session.ts` ↔ `staff-session-store.ts`/`staff-login.ts`/`staff-login-throttle.ts`/`device-binding.ts`)
- **leaf module ห้าม import กลับ** (กัน cycle): `receipt-issue.ts` · `shift-current.ts` · `table-move.ts`
- คืน `errorKey` + `params` เสมอ ไม่คืนประโยค · เงื่อนไขล้มหลังจากเขียนไปแล้วใน `$transaction` ต้อง **`throw`** ไม่ใช่ `return`
- `publishRealtimeEvent()` หลัง commit เท่านั้น · `REALTIME_DRIVER=postgres` ถ้าหลาย instance (ทั้งสอง driver emit ในเครื่องก่อน)
  · event ระดับสาขาถึงลูกค้าได้เฉพาะที่อยู่ใน `CUSTOMER_BROADCAST_EVENTS` (opt-in) — **`shift.changed` ห้ามใส่**

## รอบขาย / ตะกร้า / ออร์เดอร์

- **เรียกเช็คบิล (`bill-request.ts` · 2026-09-26):** ปักธง `ServiceSession.billRequestedAt` เท่านั้น ไม่คิดเงิน/ไม่ปิดบิล ·
  ได้เฉพาะรอบ `OPEN` ที่มีของส่งครัวแล้ว · กดซ้ำ = ok และ **ห้ามขยับเวลาเดิม** · ธงหายเองเมื่อรอบปิด (ห้ามเขียนล้างเอง) ·
  สัญญาณ `table_session.changed` · ไม่เขียน AuditLog (การกระทำของลูกค้า)

- `resolveCustomerContext()` = ด่านเดียวของทุกหน้า/action ลูกค้า · `openOrJoinServiceSession()` = แกนเดียวที่ลูกค้าและพนักงาน
  เปิดโต๊ะร่วมกัน **ห้ามก๊อปไปเขียนซ้ำ** (ไม่งั้นโต๊ะเดียวได้สองบิล) · เข้าร่วมรอบที่เปิดอยู่ · อายุ 3 ชม. ไม่ต่ออายุเอง
  · **ห้ามกรอง `expiresAt` ในนี้** (ไม่งั้นเกิดสอง `OPEN` บนโต๊ะเดียว ใบเก่ามองไม่เห็นแต่บล็อกการคิดเงิน)
- `resolveSessionByToken()` ไม่ผูก `tableId` และเดินตาม `mergedIntoSessionId` (ลึกสุด 5 ชั้น) — cookie ใบเดิมใช้ต่อได้หลังย้าย/รวมโต๊ะ
  · ลูกค้าสแกน QR เคาน์เตอร์ไม่ได้ (กันทั้งใน `resolveCustomerContext()` และ `openServiceSession()`)
- ตะกร้า = `Order.status = DRAFT` · บรรทัดเหมือนกันรวม quantity · สร้างออร์เดอร์ใช้ `session.tableId` **ไม่ใช่โต๊ะที่สแกน**
- `orderNumber` = `YYYYMMDD-NNNN` ต่อสาขาต่อวัน (เวลาสาขา · ออกเลขตอนเปิดตะกร้า จึงมีเลขกระโดด) · **จอแสดงผ่าน
  `displayOrderNumber(branch.code, …)` (`HQ-261107-07` · 2026-11-07) ห้ามพิมพ์ค่าดิบ** · คนละเรื่องกับเลขใบกำกับภาษีที่ห้ามรีเซ็ต
- `placeOrder()` กันส่งซ้ำด้วย conditional update `status: "DRAFT"` · ส่งไปแล้ว = คืนสำเร็จ ไม่ใช่ error
  · ของที่ `stationId = null` (น้ำเปล่า) ข้ามไป `READY` ตอนส่ง ไม่งั้นบิลไม่มีวันถึง `SERVED`
- หลายบิลเปิดพร้อมกันได้ที่เคาน์เตอร์ → `resolveOpenTarget()`/`takePayment()` **ปฏิเสธเมื่อมีหลายใบแต่ไม่ระบุ `sessionId`**
  (ไม่เดา "ใบล่าสุด") · `salePointBase()` คำนวณ redirect จาก `kind` ไม่รับ base จากฟอร์ม
- `setSessionCustomerName()` เฉพาะรอบที่เปิด · ค่าว่าง → `null` · โต๊ะนั่งตั้งไม่ได้
- เลขคิวใช้ `max+1` + unique `(branchId, queueDay, queueNumber)` **ไม่ใช่ `DocumentCounter` โดยตั้งใจ** — ชนกันแล้วสิ่งที่ล้มคือ
  "การเปิดบิล" ซึ่งยังไม่มีเงินเกี่ยว (ต่างจากเลขใบกำกับภาษีที่ชนแล้วการรับเงินล้มทั้งที่ลูกค้าจ่ายแล้ว)
- `closeServiceSession()` ปิดได้เฉพาะรอบที่ไม่มีของเข้าครัว (มีของแล้วต้องผ่านการคิดเงิน ไม่งั้นเป็นช่องล้างบิล)
- `cancelOrderItemByStaff()` = สิทธิ์ + เหตุผล + AuditLog (snapshot ยอด) + คิด subtotal ใหม่ ในทรานแซกชันเดียว

## เครื่องลูกค้า (opt-in · ขั้นที่ 4)

- ตรรกะที่ทดสอบได้อยู่ใน `guest-device-store.ts` (ไม่แตะ cookie) · ตัวแตะ cookie บาง ๆ อยู่ใน `guest-device.ts` · ชื่อ cookie ใน `lib/guest-cookie.ts`
- **ไม่ยินยอม = ไม่เขียนอะไรลงฐานเลย** · มีแถว `CustomerDevice(tenantId, keyHash)` = ยินยอมกับเชนนั้น · ความยินยอม **รายเชน**
  (cookie `pos_guest_no` เก็บรายการ tenantId ที่ปฏิเสธ) · หาแถวต้องใช้ `tenantId` ของโต๊ะที่สแกนเสมอ ห้ามรับจากฟอร์ม
- **ห้ามเก็บ user-agent ดิบ/IP/กุญแจจริง** — UA แปลงเป็น `deviceKind`/`osFamily` แล้วทิ้ง · ฐานเก็บ SHA-256 ของกุญแจ
- ผูกออร์เดอร์ใน `placeOrder(id, { customerDeviceId })` — เขียนใน `updateMany` DRAFT→PLACED เดียวกัน (ส่งซ้ำ count = 0 ไม่แตะ
  `lastSeenAt`) · ส่งพร้อม `placedByStaffId` = throw (ออร์เดอร์ POS ห้ามผูกเครื่อง)
- "Quên thiết bị này" = ลบแถว (`Order.customerDeviceId` SetNull · ยอดเงินไม่ขยับ) + ใส่รายการปฏิเสธ · ไม่ลบ cookie กุญแจ (อาจยังยินยอมกับเชนอื่น)
- ไม่เขียน AuditLog (AuditLog เป็นของการกระทำของพนักงาน) · จำนวนครั้งที่มา/ร้านที่เคยไป **นับจาก `Order`** ไม่เก็บเป็นคอลัมน์

## แนะนำเมนู (ขั้นที่ 5a · `menu-suggestions.ts`)

- **เป็นการนับ ไม่ใช่ ML** · หน่วย = จำนวน `serviceSessionId` ที่ต่างกัน (ไม่ใช่ quantity) · ไม่นับ DRAFT/CANCELLED ทั้งระดับรายการและออร์เดอร์
- hot: ต่อสาขา · 7 × 24 ชม. ย้อนจากตอนนี้ · ≥ 3 รอบ · favorites: ต่อเครื่อง (ทุกสาขาในเชน) · ไม่นับรอบปัจจุบัน · **เรียกเฉพาะเมื่อ
  `currentGuestDeviceId()` ไม่ null**
- ไฟล์นี้ **ไม่ตัดสินว่าขายได้** และไม่คืนชื่อ/ราคา — หน้าจอกรองด้วยเมนูจาก `getCustomerMenu()` ผ่าน `pickSuggestions()`
  ซึ่งกรอง **ก่อน** ตัดจำนวน (ไม่งั้นของหมดในอันดับต้นทำให้แถบสั้น)

## ครัว (KDS)

- `syncOrderStatusFromItems()` ที่เดียวที่ปรับสถานะบิลตามรายการ เรียกในทรานแซกชันเดียวกับที่แก้ `OrderItem` · ห้ามถอยหลัง
- กรองด้วย `OrderItem.stationId` ที่ snapshot ไว้ ห้าม join เมนูสด · ครัวเดินได้แค่ `PLACED → IN_PROGRESS → READY`
  · สถานะปลายทางอ่านจาก DB ไม่รับจากหน้าจอ
- **`getKitchenTickets()` ห้ามกรองด้วยสถานะ *บิล*** (บิลเป็น `PAID` ทันทีที่รับเงิน ของที่ยังไม่ทำจะหลุดจอ) — กรองแค่
  `notIn (DRAFT, CANCELLED)` · "ไม่มีสถานีครัว" = `stationId = null` **ห้ามสร้างเป็นแถวใน `Station`**

## คิดเงิน / รับเงิน

- บิล = รอบขาย: รวม subtotal ทุกออร์เดอร์ก่อน **แล้วคิดเซอร์วิสชาร์จ/VAT ครั้งเดียว** · `getSessionBill()` + `buildBill()`
- `billRatesForSalePoint()` ต้องใช้ทั้งใน `getTableBill()` และ `takePayment()` (สองที่ไม่ตรง = `expectedTotal` ไม่ผ่านทั้งวัน)
  · **ห้ามหยิบ `branch.serviceChargeBp` ไปใช้ตรง ๆ**
  · ซื้อกลับไม่คิดเซอร์วิสชาร์จ — วันที่อยากเก็บ **ห้ามแก้ `chargesServiceCharge()`** ให้เพิ่มคอลัมน์ที่ `Branch`
- `takePayment()`: คำสั่งแรกคือปิดรอบแบบมีเงื่อนไข (`updateMany` where `OPEN`) · `count === 0` → คืน Payment ใบเดิม
  (กดซ้ำภายใน 60 วินาทีพากลับใบเดิม) · ยอดคิดใหม่ในทรานแซกชัน `expectedTotal` ใช้แค่ตรวจว่าบิลเปลี่ยน ·
  ตะกร้า `DRAFT` ที่มีของ = จ่ายไม่ได้ · snapshot อัตราลง `Payment` · อ่านกะด้วย `resolveOpenShiftId(tx, …)` **ในทรานแซกชัน**
- `distributeByWeight()` (largest remainder) กระจายยอดลง `Order` · `Order.grandTotal` ประกอบจากชิ้นส่วนของแถวตัวเอง
  **ห้ามคิดเซอร์วิสชาร์จ/VAT ใหม่ทีละใบ**
- `canTakePayment` = OWNER/MANAGER/CASHIER (คนถือเงินแยกจากคนเสิร์ฟ)
- ส่วนลดพนักงาน: `ServiceSession` เก็บแค่ "ใครกิน" อัตราอ่านสดจาก `Branch.staffMealDiscountBp` แล้ว snapshot ลง `Payment`
  (`discountBp` + `staffCustomerId`) · ทุกตำแหน่งติดธงได้ แต่ AuditLog **ทั้งตอนติดและตอนปลด** · หนึ่งคนหนึ่งบิลที่เปิดอยู่

## โปรโมชัน (2026-09-29 · spec `archive/report/2026-09-29-plan-promotions-design.md`)

- **ราคาโปรตัดสินใน `menu-resolve.ts` ที่เดียว** (`promotion` + `promoPrice` ต่อเมนู คิด ณ `now` ตามเวลาร้าน) · `promotions.ts` แค่โหลดโปรของร้าน
  (ไม่มีแถว `PromotionBranch` = ทุกร้าน) กับหา `nextPromotionChangeAt()` · กติกาบริสุทธิ์อยู่ `lib/promotion.ts` · นาฬิการ้าน `lib/branch-clock.ts`
- **ส่วนลดล็อกบนบรรทัดตอนใส่ตะกร้า** (`promotionId` · `promotionNameSnapshot` · `unitDiscount`) · `unitPriceSnapshot` = ราคาก่อนลด ·
  `lineTotalOf(..., unitDiscount)` **บังคับส่ง** · รวมบรรทัดเฉพาะเมื่อโปรตรงกันด้วย · แก้จำนวนไม่คิดโปรใหม่
- ไม่ซ้อนโปร (ลดมากสุด · เสมอ = สร้างก่อน) · ลดเฉพาะราคาฐาน · ไม่ติดลบ · AMOUNT ใช้ได้เฉพาะร้านสกุลเดียวกับ `Tenant.menuCurrency`
- `promotionTotal` ของบิล/ใบเสร็จเป็น **ข้อมูลแสดงผล** — subtotal หักไปแล้วในแต่ละ `lineTotal` **ห้ามส่งเข้า `calculateBill()` ซ้ำ** ·
  มื้อพนักงานคิดบนยอดหลังโปร
- หลังร้าน `promotion-admin.ts`: `canManagePromotions()` (OWNER) ตรวจเองทุกฟังก์ชัน · id ทุกตัวต้องเป็นของเชน · AuditLog `promotion.*` ·
  เคยถูกใช้ = ปิดแทนลบ · ประกาศ `announceMenuChanged(staff, "chain")` หลัง commit

## ใบเสร็จ

- `Receipt` แยกจาก `Payment` และ **snapshot ตัวตนผู้ขาย + ข้อความท้ายใบ** ห้าม join `Tenant`/`Branch` สดตอนพิมพ์ซ้ำ
  · ใบลดหนี้ในอนาคต = Receipt อีกแถวที่อ้างใบเดิม · อ้าง `Payment` ห้ามใช้ผลบวกของ `Order`
- เลขใบ: `DocumentCounter` `update … { increment: 1 }` **ในทรานแซกชันเดียวกับรับเงิน** (ไม่ซ้ำ · ไม่มีรูเมื่อ rollback)
  · ใช้ `update` ไม่ใช่ `upsert` โดยตั้งใจ — แถว counter ต้องมีก่อน (`createBranch()` และ seed สร้างทุกชุดใน `DOCUMENT_SERIES`)
  · **ออกใบตอนรับเงิน ไม่ใช่ตอนกดพิมพ์** · `Receipt.number` unique ต่อสาขา · เลขนี้ห้ามรีเซ็ตตลอดกาล
- `canReprintReceipt` = OWNER/MANAGER/CASHIER · `canBrowseReceipts` = OWNER/MANAGER · AuditLog `receipt.print` ทุกครั้งรวมครั้งแรก

## กะ

- **ฐานกันสองกะเปิดพร้อมกัน** (partial unique index) → `openShift()` แปลง `P2002` เป็น `error.shift_already_open`
- ปิดกะ = conditional update + รวมยอด **ในทรานแซกชันเดียวกัน** · `count === 0` คืนใบเดิม · ส่วนต่างไม่เป็นศูนย์ต้องมีหมายเหตุ (บังคับที่นี่)
- เงินในลิ้นชัก = `grandTotal` ไม่ใช่ `receivedAmount` · QR ไม่เข้าลิ้นชักแต่ขึ้นบรรทัดแยก
- X คิดสด (`getShiftReport()` รับเฉพาะกะที่เปิด) · กะที่ปิดอ่านผ่าน `getShift()` ทางเดียว · `breakdown` (Json) อ่านอย่างเดียว
  · `summarizePayments()` เป็นแกนเดียวของ X และการปิดกะ และต้อง generic ที่พารามิเตอร์ `shift`
- **กะไม่ใช่ด่านขวางการขาย** (`shiftId = null` ได้ · นับแยกด้วย `getCashOutsideShift()`) · ไม่มี "ปิดวัน" · ไม่มีบรรทัด refund ที่เป็น 0 ตลอดกาล
- `canManageShift` = ชุดเดียวกับ `canTakePayment` · `canViewShiftHistory` = OWNER/MANAGER · `branch-time.ts` **ไม่ครอบช่วงกะ**

## ย้าย / รวมโต๊ะ

- `loadMovableSession()` = ด่านเดียว "รอบนี้ขยับได้ไหม" (สาขาเดียวกัน · OPEN · ไม่มี Payment · ไม่ติดธงส่วนลด · DINE_IN)
- ย้ายกับรวมเป็นสองฟังก์ชัน (รวมผิดแยกกลับไม่ได้) · `foldDraftCarts()` ยุบตะกร้าเหลือใบเดียว · `pax` บวกกัน ·
  AuditLog เก็บยอดทั้งสองก้อน (`movedAmount` + `targetAmountBefore`)

## เมนู / ตั้งค่า / จุดขาย (หลังร้าน)

- **เมนูกลางของเชน** (2026-09-24): สี่ตารางเมนูมี `tenantId` + `branchId` nullable (`null` = ของเชน) ·
  ร้านเห็นแถวผ่าน `menuScopeFor(branch)` เท่านั้น (`menu-scope.ts`) · ราคา/ขายได้ไหม/สถานีตัดสินที่ `menu-resolve.ts` ที่เดียว
  (`SellReason`: `chain_stopped` · `not_offered` · `sold_out` · `no_price` · `no_station`) · กลุ่มบังคับที่ไม่เหลือตัวเลือกขายได้ = เมนูขายไม่ได้
- ค่าตั้งต่อร้าน (`MenuItemBranchSetting` · `ModifierBranchSetting`) ใช้กับ **แถวเชนเท่านั้น** · ไม่มีแถว = ขาย/ไม่หมด/ราคาเชน ·
  เขียนด้วย `staff.branchId` เสมอ · **ของหมดบนแถวเชน = หมดเฉพาะร้านนั้น** (แม้คนกดเป็นเจ้าของ) · หยุดขายทั้งเชน = `setChainStopped()`
- สิทธิ์: แถวเชน = `canEditChainMenu()` (OWNER) · แถวร้าน + ค่าตั้งร้าน = `canEditMenu()` · เมนูเชนอยู่ได้เฉพาะหมวดเชน · ผูกได้เฉพาะกลุ่มเชน
  · เรียงลำดับภายในเจ้าของเดียวกัน · AuditLog `metadata.scope` = chain/branch · แก้ของเชน announce ทุกร้าน
- ราคาเชนอยู่ในสกุล `Tenant.menuCurrency` · ร้านคนละสกุลต้องตั้งราคาเอง (ไม่แปลงอัตรา) · **ยกเว้นส่วนต่าง 0 ใช้ได้ทุกสกุล**
- สถานีผูกด้วย **รหัส** (`MenuItem.stationCode`) หา `Station` ของร้านตอนสั่ง → snapshot ลง `OrderItem.stationId` ·
  เปลี่ยนรหัส/ลบสถานีที่เมนูในขอบเขตใช้อยู่ไม่ได้ (`error.station_code_in_use` · `error.station_has_items`)
- **รูปเมนู (`menu-image.ts` · 2026-09-26):** bytes อยู่ในตาราง `MenuImage` · อัปผ่าน `POST /api/menu-images` ได้ URL ไปเติม
  `MenuItem.imageUrl` แล้ว **ผูกกับเมนูผ่าน `upsertMenuItem()` เดิม** (ไฟล์นี้ไม่แตะ `MenuItem` ไม่เขียน AuditLog) ·
  ชนิดไฟล์จาก **magic bytes** (`lib/menu-image.ts` · JPEG/PNG/WebP) **ห้ามรับ SVG** · ≤ 2 MB · `GET` ไม่ต้องล็อกอิน cache immutable
  · **ห้ามดึงคอลัมน์ `data` ในลิสต์** · เป็น Route Handler ไม่ใช่ Server Action (action จำกัด body 1 MB)
- **แปลชื่อเมนูรายจาน (`dish-translate.ts` · 2026-11-07):** ภาษา `DISH_LANGUAGES` (th/lo/zh/ko) **ไม่ใช่ภาษาจอ** — เก็บในคอลัมน์ `translations`
  เดียวกับ `en` · `translateDish()` **ไม่เขียนฐาน** คืนข้อความให้ฟอร์มเติม เจ้าของกดบันทึกเอง · ลูกค้าอ่านของที่บันทึกแล้ว (ไม่เรียก AI ตอนกด)
  · ไม่มี `ANTHROPIC_API_KEY` = `error.ai_not_configured` · การบันทึกผ่าน `applyTranslationPatch()` — ภาษา/ช่องที่ไม่ได้ส่ง = คงเดิม · ว่าง = ลบช่องนั้น · `null` = ล้างทั้งหมด (ห้ามแทนที่ทั้งคอลัมน์ — เคยลบชื่อลาว 2026-12-22)
- `menu-admin.ts` แยกจาก `menu.ts` เด็ดขาด (ไฟล์หลังกรอง `isAvailable` ทุกชั้นให้ลูกค้า — ห้ามรวมเป็น flag)
- ลบได้เฉพาะของที่ไม่เคยถูกใช้ (นับ `OrderItem`/`OrderItemModifier` ก่อน) ที่เหลือปิดขาย · `minSelect` > จำนวนตัวเลือก = ปฏิเสธ
  · `sortOrder` ไม่มี unique → เขียนเลขใหม่ทั้งชุด · AuditLog เก็บราคาก่อน-หลังเสมอแม้ไม่เปลี่ยน
- ตั้งค่า: `canEditSettings` (OWNER/MANAGER) · `canEditTaxSettings` (OWNER) · `canEditChainInfo` (OWNER) ·
  **เปลี่ยนสกุลเงินไม่ได้ถ้าสาขาเคยรับเงิน** · บิลที่ปิดแล้วต้องไม่ขยับเมื่อแก้อัตรา · `percentToBp()` ห้ามคูณ float ·
  เลขภาษีเป็นกฎต่อประเทศ (`error.tax_id_invalid.${currency}`) ห้ามฮาร์ดโค้ดกฎไทย · คำเตือน "ระบบสาธิต" บนใบเสร็จแก้ไม่ได้โดยตั้งใจ
- จุดขาย: `tableCode` สุ่มด้วย `randomBytes` (ตัด `0/O 1/l/I`) unique ทั้งระบบ · **ห้ามเปลี่ยน `kind` ของจุดขายที่มีประวัติ** ·
  ห้ามปิดใช้งานเมื่อมีบิลเปิด · **ลบโต๊ะต้องนับ `ServiceSession` เอง** (FK เป็น Cascade) · ออก QR ใหม่ไม่ฆ่ารอบที่เปิดอยู่
  (AuditLog เก็บรหัสเก่า) · ลบสถานีครัวได้เฉพาะที่ไม่เคยใช้

## พนักงาน / session / เครื่อง / เชน

- cookie เก็บแค่ `jti` (id ของ `StaffSession`) · DB ตัดสินทุก request · cookie ต่อจอ (`pos_`/`kds_`/`admin_staff_session`)
  · **ตั้งใจไม่มี fallback ให้ cookie รุ่นเก่าที่ไม่มี `jti`** (fallback = ทางเข้าที่ยกเลิกไม่ได้)
- `StaffLoginThrottle` ต่อ (เชน, รหัสที่พิมพ์) · 5 ครั้ง/ล็อก 5 นาที · **ตรวจล็อกก่อนตรวจ PIN เสมอ** · AuditLog `staff.login` + `staff.login_failed`
- `canAssignRole()` แก้ได้เฉพาะตำแหน่งต่ำกว่าตัวเอง · ห้ามแก้บัญชีตัวเอง (ด่าน "เหลือเจ้าของหนึ่งคน" เป็นตาข่ายรอง ห้ามลบ)
  · รีเซ็ต PIN/ปิดบัญชี = เตะทุกเครื่อง + บอกจำนวน · **ห้ามเก็บ PIN/hash ลง AuditLog** · ไม่มีการลบพนักงาน
- token เครื่องกับ token พนักงานเซ็นด้วยกุญแจเดียวกัน (`signed-token.ts`) → **ตรวจรูปร่าง payload เสมอ** (`typ: "device"` / `jti`)
- ตั้งเครื่อง (กติกา 2026-11-07): **รหัสเชน + รหัสพนักงาน + PIN ของตัวเอง** · พนักงาน active ทุกตำแหน่ง · เครื่องผูกกับ
  **สาขาบ้าน** (`Staff.branchId` · เจ้าของก็ได้สาขาบ้าน สลับสาขาในหลังร้าน) · สิทธิ์ที่ `canBindDevice()` · ผิดข้อไหนก็ข้อความเดียว ·
  สำเร็จ = ปิด session ทั้งสามจอ + ล้างชื่อคนล่าสุด → **ล็อกอินจอที่เปิดอยู่ให้เลยผ่าน `authenticateStaff()`** (ไม่เขียนด่านล็อกอินซ้ำ)
  · ตำแหน่งที่เข้าจอนั้นไม่ได้ (`canAccessScreen`) = ผูกเครื่องแต่ไม่ออก session · PIN ผิดนับรวมตัวนับล็อกอิน · AuditLog `device.bind`
- สลับสาขา (หลังร้านเท่านั้น) = **สร้าง session ใหม่ก่อน แล้วปิดใบเดิม** ในทรานแซกชันเดียว
- `createBranch()` = Branch + แถว counter ทุกชุด + AuditLog ในทรานแซกชันเดียว · หน้าเชนใช้ `paidTodayWhere()` ร่วมกับหน้าสรุปวันนี้
  · **ยอดรวมหนึ่งบรรทัดต่อสกุลเงิน ห้ามบวกข้ามสกุล**

## รายงาน / สรุปวันนี้ / AuditLog

- ยอดเงินจาก `Payment` เสมอ · สรุปวันนี้นับเมนูขายดีจากของที่ **ส่งเข้าครัวแล้ว** · รายงานนับจากบิลที่ **จ่ายแล้ว** ในช่วงนั้น (ต่างกันโดยตั้งใจ)
- จัดกลุ่มวัน/ชั่วโมงใน JS ตาม `Branch.timezone` ไม่ใช่ `date_trunc` · เพดาน `MAX_REPORT_DAYS` = 92 **ห้ามเพิ่มเฉย ๆ**
  (ต้องย้ายการจัดกลุ่มไป SQL ก่อน) · วันที่ไม่มียอดเติม 0
- CSV: Route Handler (ไม่ใช่ Server Action) ตรวจสิทธิ์ซ้ำเอง ตอบ 403 · **มี BOM** · ยอดเป็นจำนวนเต็มดิบ + สกุลในชื่อคอลัมน์ · CRLF
- `lib/audit-log.ts` **ห้ามซ่อนแถวที่ไม่รู้จัก** (action/คีย์ไม่มีป้าย = แสดงชื่อดิบ · `metadata` เป็น null/array/string ต้องไม่พัง
  — แถวที่หายจากจอทำให้คนสืบสวนสรุปว่าไม่มีเหตุการณ์) · รายการ action ในตัวกรองมาจาก `groupBy`
- **ห้ามแสดงคอลัมน์/บรรทัดที่เป็น 0 ตลอดกาล** สำหรับฟีเจอร์ที่ยังไม่มี (ต้นทุน · กำไร · refund) — ซ่อน และไม่เขียนบอกบนจอ
  (กฎใหม่ของงาน UI ชิ้นที่ 1 · รายการของที่ยังไม่ทำอยู่ที่ `docs/admin/spec-vs-current.md`)
- `client-ip.ts` เก็บแค่ IP ไม่เก็บ user-agent · คืน null ได้ (สคริปต์ไม่มี request)
- **เทียบข้ามร้าน (`chain-compare.ts` · ขั้นที่ 5b):** ตัวเลขต่อร้าน **ต้องมาจาก `getSalesReport()`** ห้ามเขียน query ยอดใหม่
  (หน้าเทียบกับหน้ารายงานของร้านต้องตรงกัน) · วันตาม timezone ของแต่ละร้าน · จัดกลุ่มตามสกุล ยอดรวมเฉพาะในกลุ่ม ·
  `shareBp` จำนวนเต็ม (ปัดลง) · สิทธิ์ `canManageChain()` ตรวจซ้ำในไฟล์
- หน้าที่คนตำแหน่งอื่นเข้าไม่ได้ให้ redirect ไปที่ที่เขาใช้ได้ (เช่น `/admin/menu`) ไม่ใช่ขึ้นว่าไม่มีสิทธิ์
