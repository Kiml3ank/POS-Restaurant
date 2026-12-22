# DemoPay: ใบเสร็จขึ้นหลังจ่าย + ปุ่มดาวน์โหลด + ธีมเดียวกับแอป · 2026-12-22

- จ่ายสำเร็จที่ `/pay/<token>` → แสดง `<ReceiptDocument>` ใบเดียวกับที่ร้านพิมพ์ + ปุ่มดาวน์โหลดเป็น PNG (`LAORUM-<เลขใบเสร็จ>.png`)
  · ก่อนจ่ายยังไม่เห็นรายการอาหาร (`getDemoPayReceipt()` คืน null จนกว่าคำขอเป็น PAID) · แทนลิงก์ "Xem hóa đơn" เดิม
- รูปวาดจาก DOM ในเบราว์เซอร์ (`lib/paint-element.ts`) — layout ชุดเดียว · ไม่ลงไลบรารี · ไม่ใช้ `foreignObject` (Safari ส่งออกไม่ได้)
- ธีม: `.pos-skin` ที่ layout ของ `(demo-bank)` · โครงร่วม `/pay` + `/b` ที่ `_components/demo-pay-shell.tsx`
- ตรวจ: smoke 29/29 (demo-bank +3 เคส) · กดจ่าย + ดาวน์โหลดจริงใน Chrome จอ 390px · **ยังไม่ได้ลองบน iPhone/Safari จริง**
