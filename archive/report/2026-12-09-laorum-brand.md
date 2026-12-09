# โลโก้ + ชื่อร้าน "LAORUM POS" (2026-12-09)

ผู้ใช้ส่งภาพโลโก้ (ລາວລໍາ · LAORUM · POS SYSTEM) และสั่งตั้งชื่อระบบเป็น **LAORUM POS**

## ที่เปลี่ยน
- `scripts/app-icon/brand-logo.ts` (ใหม่) — ภาพต้นฉบับ → `public/brand/laorum-logo.png` (หมึกถ่าน #2B2B2B บนพื้นโปร่ง · ตัดขอบ · กว้าง 1200)
  และ `scripts/app-icon/laorum-mark.png` (ส่วนบน: หลังคา + ລາວລໍາ) · รัน `npx tsx scripts/app-icon/brand-logo.ts <ภาพ>`
- `scripts/app-icon/generate.ts` — ไอคอนแอป/favicon สร้างจาก `laorum-mark.png` บนพื้นครีม (แทนไอคอนเคาน์เตอร์+กระดิ่ง · ลบ `counter-icon.svg`) · `npm run icons`
- `components/brand-logo.tsx` (ใหม่) — แสดงบนหน้าล็อกอิน POS / ครัว / หลังร้าน และหน้าแรก `/` · จอครัวกลับสีเป็นหมึกขาว (`.brand-logo` ใน `globals.css`)
- ชื่อ: `app.title` vi/en = "LAORUM POS" · manifest `name` "LAORUM POS" / `short_name` "LAORUM" · iPhone home screen "LAORUM"
- ชื่อแบรนด์เป็นค่าคงที่ ไม่แปลตามภาษา · แถบหัวจอพนักงาน (ป้าย "POS"/"Quản trị"/"Chế biến") ไม่ได้เปลี่ยน

## ตรวจ
`tsc` ✓ · `eslint` ✓ · `npm run build` ✓ · prod :3002 — `<title>LAORUM POS</title>` + manifest ถูก · ดูภาพหน้าล็อกอิน POS/KDS ที่ 1440x900 แล้ว
· ไม่ได้รัน smoke (ไม่แตะตรรกะธุรกิจ) · ไอคอนที่ติดตั้งไว้แล้วบนเครื่องต้องลบแล้วติดตั้งใหม่ถึงจะเห็นโลโก้ใหม่

## เอกสารวิทยานิพนธ์ (ผู้ใช้สั่งต่อในวันเดียวกัน)
- md: `phan-1-mo-dau.md` (ย่อหน้าชื่อผลิตภัณฑ์ LAORUM POS) · `phan-2-chuong-4-cai-dat.md` 4.3.1 (ข้อ "Nhận diện thương hiệu") ·
  `phan-3-ket-luan.md` (ผลลัพธ์ข้อแรก) · `kich-ban-thuyet-trinh.md` (Restaurant POS → LAORUM POS)
- Word ประกอบใหม่ด้วย `build-thesis.py` + `finish-thesis.ps1` → 78 หน้าเท่าเดิม · ชื่อขึ้นหน้า 13/67/75
  · Docker ไม่ได้เปิด → ใช้ภาพแผนภาพ 21 ภาพที่ดึงจาก docx เดิม (ลำดับ r:embed = d01…d21) แทนการเรนเดอร์ PlantUML ใหม่
- สไลด์: `build-slides.py` — โลโก้ขาว (`slide-assets/laorum-logo-white.png`) บนปกและสไลด์ขอบคุณ · footer มี "LAORUM POS" ·
  โน้ตผู้พูดสไลด์ปกบอกชื่อผลิตภัณฑ์ · เทียบข้อความกับ deck เดิมแล้ว ต่างเฉพาะจุดที่แก้ · ดูภาพ PDF ที่ส่งออกด้วย PowerPoint แล้ว

## ภาพหน้าจอเว็บแอปในเล่ม Word (ผู้ใช้แจ้งว่าไม่มีรูป · 2026-12-09)
- `build-thesis.py` รับบรรทัด `![คำบรรยาย](hinh/x.jpg)` → ภาพเต็มความกว้าง + กรอบเทาบาง + คำบรรยาย "Hình 4.N" (ภาพแนวตั้งสูงไม่เกิน 5.6 นิ้ว)
- 4.3.3 เขียนใหม่: 8 ภาพใน `docs/do-an-2/hinh/` (ล็อกอินพร้อมโลโก้ ถ่ายใหม่ด้วย `POS_DEMO_HINTS=0` · อีก 7 ภาพจาก `slide-assets/` ถ่าย 2026-11-25)
- เล่มเป็น 85 หน้า · รายการภาพ 30 รายการ (21 แผนภาพ + 8 ภาพหน้าจอ + หัวรายการ)

## หน้าล็อกอิน: เหลือแค่โลโก้ (ผู้ใช้สั่ง 2026-12-09)
- ทั้งสามหน้า (POS/ครัว/หลังร้าน): ตัดหัวเรื่องตัวโต + คำอธิบาย · คอลัมน์ซ้าย = แถวป้ายจอ + ปุ่มภาษา แล้วโลโก้ใหญ่กลางคอลัมน์
  (`w-[240px] sm:w-[380px] xl:w-full xl:max-w-[620px]`) · คำใบ้ทดลอง/หมายเหตุ audit ของหลังร้านคงอยู่ล่าง
- ลบคีย์ที่ไม่ใช้แล้ว `{pos,kds,admin}.login.{hero1,hero2,intro}` จาก vi/en
- ตรวจ: tsc ✓ · eslint ✓ · build ✓ · ภาพ 1440x900 (POS/ครัว) · 1536x791 (หลังร้าน) · 1180x820 (iPad) · 500x900 · ภาพ Hình 4.1 ในเล่มถ่ายใหม่แล้ว
