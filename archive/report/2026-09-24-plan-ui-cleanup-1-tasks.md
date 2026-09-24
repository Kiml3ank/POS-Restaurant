# ลดความรกของ UI ชิ้นที่ 1 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ไม่มีข้อความ dev/วิทยานิพนธ์/ฟีเจอร์ที่ยังไม่ทำ เหลือบนจอทำงาน และหนึ่งความหมายใช้คำเดียว (vi/en)

**Architecture:** แก้เฉพาะชั้นแสดงผล — พจนานุกรม `lib/i18n/{vi,en}.ts` + ไฟล์ใน `app/` ที่ render ข้อความเหล่านั้น
+ component ใหม่หนึ่งตัวสำหรับคำใบ้ล็อกอินทดลอง · กติกาคำศัพท์ถูกตรึงด้วยเคสใหม่ใน `scripts/smoke-i18n.ts` (ไม่แตะ DB)

**Tech Stack:** Next.js 16.2 App Router · TypeScript · tsx smoke scripts

**Spec:** `archive/report/2026-09-24-plan-ui-cleanup-1-design.md`

## Global Constraints

- ไม่แตะ `lib/server/*` · schema · ตรรกะธุรกิจ — ไฟล์ที่แก้ได้: `app/` · `components/` · `lib/i18n/` · `scripts/smoke-i18n.ts` · `.env.example` · `app/CLAUDE.md` · `CLAUDE.md`
- ลบคีย์ต้องลบทั้ง `vi.ts` และ `en.ts` (`en.ts` เป็น `Record<MessageKey, string>`)
- คอมเมนต์ในโค้ดภาษาไทย · ข้อความบนจอเป็นคีย์ vi/en
- สาขา = **nhà hàng / restaurant** · ข้อยกเว้นถ้อยคำภาษี/กฎหมาย: `error.business_names_required` · `error.tax_id_invalid.*` · `admin.settings.branchName` · คีย์ `dev.*` (หน้า dev index)
- บิลที่กำลังคิดเงิน = **hóa đơn / bill** · ใบที่พิมพ์ = **phiếu (thanh toán) / receipt** · ข้อยกเว้น `receipt.kind.TAX_ABB`
- เครื่อง = **máy / device**
- คำใบ้ล็อกอินทดลองแสดงเฉพาะ `process.env.POS_DEMO_HINTS === "1"`
- เก็บไว้: `bill.qrDemoTag` · `bill.qrDemoHint` · `bill.qrDemoNotice` · `receipt.demoNotice` · คำเตือนของที่ยังไม่เสิร์ฟ
- ไม่ commit จนกว่าผู้ใช้สั่ง (`CLAUDE.md` §4) — ขั้น "Commit" ในแต่ละ task = `git add` เตรียมไว้เท่านั้น
- สาขางาน `feat/ui-cleanup-1` แยกจาก `main`

## Review Focus

1. **หน้าล็อกอินเมื่อปิดคำใบ้** — คอลัมน์ซ้ายต้องไม่เหลือเส้น `rule` ลอย ๆ และ HTML ต้องไม่มี `1234` เลย (ไม่ใช่แค่ซ่อนด้วย CSS) → Task 3 Step 5
2. **หลังร้านของตำแหน่งที่แก้เมนูไม่ได้** — ป้าย `admin.access.soldOut` ต้องยังขึ้น (ลบแค่ป้ายของคนสิทธิ์เต็ม) → Task 2 Step 6 (curl ด้วย cookie ของ `003`)
3. **แถบข้าง POS ของตำแหน่งที่เข้าจอครัว/หลังร้านไม่ได้** — แถวจาง "Không có quyền" ยังต้องแสดง (ลบแค่เลขและแถวที่ไม่มี href) → Task 2 Step 6
4. **ข้อความ error ที่เปลี่ยนคำ** — ผู้ใช้เห็นผ่าน `errorKey` เท่านั้น smoke ตรวจที่คีย์ จึงไม่พัง แต่ต้องอ่านประโยคใหม่ว่ายังเป็นภาษาเวียดนามที่ถูก ("nhà hàng của bạn") → Task 1 Step 5
5. **หน้าเชนของเจ้าของ** — คำ "nhà hàng" ที่แปลว่า "ร้านในเชน" อยู่แล้วต้องไม่ถูกแก้ซ้ำ/เพี้ยน (สคริปต์แทนที่แตะเฉพาะ "chi nhánh" ไม่แตะ "nhà hàng") → Task 1 Step 5 (diff เฉพาะบรรทัดที่มี chi nhánh)

---

### Task 0: เตรียมสาขา

- [ ] `git switch -c feat/ui-cleanup-1` (จาก `main` ที่สะอาด — มีแค่ `thesis weekly report/` ที่ไม่อยู่ใน git)
- [ ] `docker compose up -d` (smoke ชุดอื่นใช้ DB · smoke:i18n ไม่ใช้)

### Task 1: คำศัพท์เดียวทั้งระบบ

**Files:**
- Modify: `scripts/smoke-i18n.ts` (เพิ่มหัวข้อใหม่ก่อนบรรทัด `console.log(\`\nรวม …`)
- Modify: `lib/i18n/vi.ts` · `lib/i18n/en.ts`

**Interfaces:** Produces — ค่าคงที่ `LEGAL_BRANCH_WORDING` ใน smoke-i18n (Task 2 เพิ่มเคสต่อในหัวข้อเดียวกัน)

- [ ] **Step 1: เขียนเคสที่ต้องพังก่อน** — เพิ่มใน `main()` ของ `scripts/smoke-i18n.ts` ก่อนบรรทัดสรุป:

```ts
  console.log("\n── 9. คำศัพท์บนจอ (งาน UI ชิ้นที่ 1) ─────────────────────────\n");

  /**
   * หนึ่งความหมายหนึ่งคำ (spec 2026-09-24 หัวข้อ 3) — ตรวจที่พจนานุกรมเพราะทุกคำบนจอมาจากที่นี่
   * สาขาเรียก "nhà hàng" ยกเว้นถ้อยคำทางภาษี/ทะเบียนธุรกิจที่ต้องใช้คำตามกฎหมาย
   */
  const isLegalBranchWording = (key: string) =>
    key === "error.business_names_required" ||
    key === "admin.settings.branchName" ||
    key.startsWith("error.tax_id_invalid.") ||
    key.startsWith("dev.");

  const viBranchWord = viKeys.filter(
    (key) => /chi nhánh/i.test(viRecord[key]) && !isLegalBranchWording(key),
  );
  check("vi: สาขาเรียก nhà hàng (chi nhánh เหลือแค่ถ้อยคำกฎหมาย)", viBranchWord.length === 0, viBranchWord.join(", "));

  const enBranchWord = enKeys.filter(
    (key) => /\bbranch/i.test(enRecord[key]) && !isLegalBranchWording(key),
  );
  check("en: สาขาเรียก restaurant (branch เหลือแค่ถ้อยคำกฎหมาย)", enBranchWord.length === 0, enBranchWord.join(", "));

  const viDeviceWord = viKeys.filter((key) => /thiết bị/i.test(viRecord[key]));
  check("vi: เครื่องเรียก máy ไม่ใช่ thiết bị", viDeviceWord.length === 0, viDeviceWord.join(", "));

  /**
   * ใบที่พิมพ์ = "phiếu" เพราะ "hóa đơn" ในเวียดนามชวนให้เข้าใจเป็นใบกำกับภาษีตามกฎหมาย
   * ซึ่งระบบนี้ไม่ได้ออก · TAX_ABB เป็นชื่อทางการของเอกสารจึงยกเว้น
   */
  const receiptKeys = [
    "error.cannot_print_receipt",
    "error.cannot_browse_receipts",
    "error.receipt_not_found",
    "msg.business_saved",
    "audit.action.receipt_print",
    "admin.settings.timezone",
  ];
  const receiptAsBill = [
    ...receiptKeys,
    ...viKeys.filter((key) => key.startsWith("receipt.") && key !== "receipt.kind.TAX_ABB"),
  ].filter((key) => /hóa đơn/i.test(viRecord[key]));
  check("vi: ใบเสร็จเรียก phiếu ไม่ใช่ hóa đơn", receiptAsBill.length === 0, receiptAsBill.join(", "));
```

- [ ] **Step 2: รันให้เห็นว่าพัง**

Run: `npm run smoke:i18n`
Expected: FAIL 4 เคสใหม่ · รายละเอียดแสดงชื่อคีย์ (vi สาขา ~30 · en สาขา ~27 · thiết bị 17 · ใบเสร็จ 6)

- [ ] **Step 3: แทนที่คำด้วยสคริปต์ชั่วคราว** — เขียนไฟล์ใน scratchpad (ไม่ใช่ในโปรเจกต์) `retitle.mjs`:

```js
// แทนที่คำในค่าของพจนานุกรมทีละบรรทัด — ข้ามคีย์ที่เป็นถ้อยคำกฎหมาย
import { readFileSync, writeFileSync } from "node:fs";

const legal = (key) =>
  key === "error.business_names_required" ||
  key === "admin.settings.branchName" ||
  key.startsWith("error.tax_id_invalid.") ||
  key.startsWith("dev.");

function rewrite(file, rules) {
  const lines = readFileSync(file, "utf8").split("\n");
  let changed = 0;
  const out = lines.map((line) => {
    const m = line.match(/^\s*"([^"]+)":/);
    const key = m?.[1];
    let next = line;
    for (const [pattern, replacement, opts] of rules) {
      if (!key || (opts?.skipLegal && legal(key)) || (opts?.only && !opts.only.includes(key))) continue;
      next = next.replace(pattern, replacement);
    }
    if (next !== line) changed += 1;
    return next;
  });
  writeFileSync(file, out.join("\n"));
  console.log(file, changed, "lines");
}

const receiptKeys = [
  "error.cannot_print_receipt", "error.cannot_browse_receipts", "error.receipt_not_found",
  "msg.business_saved", "audit.action.receipt_print", "admin.settings.timezone",
];

rewrite("lib/i18n/vi.ts", [
  // ใบเสร็จก่อน — "lịch sử hóa đơn của chi nhánh" ต้องได้ "lịch sử phiếu của nhà hàng"
  [/hóa đơn/g, "phiếu", { only: receiptKeys }],
  [/chi nhánh/g, "nhà hàng", { skipLegal: true }],
  [/Chi nhánh/g, "Nhà hàng", { skipLegal: true }],
  [/thiết bị/g, "máy"],
  [/Thiết bị/g, "Máy"],
]);

rewrite("lib/i18n/en.ts", [
  [/the whole branch's/g, "the whole restaurant's", { skipLegal: true }],
  [/the branch's/g, "the restaurant's", { skipLegal: true }],
  [/the branch sales summary/g, "the restaurant's sales summary", { skipLegal: true }],
  [/\bbranch settings/g, "restaurant settings", { skipLegal: true }],
  [/\bBranch timezone/g, "Restaurant timezone", { skipLegal: true }],
  [/\bbranch\b/g, "restaurant", { skipLegal: true }],
  [/\bBranch\b/g, "Restaurant", { skipLegal: true }],
]);
```

Run: `node "<scratchpad>/retitle.mjs"` จากราก repo

- [ ] **Step 4: รันให้ผ่าน**

Run: `npm run smoke:i18n`
Expected: PASS ทุกเคส (รวม "จำนวนคีย์เท่ากัน" เดิม)

- [ ] **Step 5: อ่าน diff ทีละบรรทัด** — `git diff lib/i18n` · ตรวจว่า
  - "số hóa đơn" ใน `shift.field.billCount` · `admin.reports.bills` · `audit.field.orderCount` **ไม่ถูกแตะ** (เป็นจำนวนบิล ถูกแล้ว)
  - `msg.business_saved` vi = "…· phiếu tiếp theo sẽ dùng giá trị mới"
  - `admin.settings.timezone` vi = "Múi giờ nhà hàng (dùng để chốt ngày cho số phiếu/báo cáo)"
  - ประโยค vi ที่ขึ้นต้นด้วย "Nhà hàng này…" / "Nhà hàng chưa có…" อ่านเป็นภาษาเวียดนามที่ถูก
  - en: "Restaurant timezone (used to cut off the day for bill numbers/reports)" → แก้มือเป็น "…for receipt numbers/reports" ให้ตรงกับ vi
  - en ไม่มี "restaurant restaurant" / "a restaurant" ที่ควรเป็น "an"
  - บรรทัดที่มีคำว่า "nhà hàng" อยู่แล้ว (หน้าเชน/ตั้งเครื่อง) ไม่อยู่ใน diff
- [ ] **Step 6:** `npx tsc --noEmit` ผ่าน · `git add lib/i18n scripts/smoke-i18n.ts`

### Task 2: ลบข้อความ dev/วิทยานิพนธ์ออกจากจอ

**Files:**
- Modify: `scripts/smoke-i18n.ts` (ต่อท้ายหัวข้อ 9)
- Modify: `app/(pos)/pos/_components/pos-sidebar.tsx`
- Modify: `app/(admin)/admin/_components/admin-nav.tsx:135-142`
- Modify: `app/(admin)/admin/page.tsx:224-228`
- Modify: `app/(admin)/admin/reports/page.tsx:147-148`
- Modify: `app/(pos)/pos/page.tsx:151`
- Modify: `app/(pos)/layout.tsx:57-60`
- Modify: `app/(pos)/pos/table/[tableId]/page.tsx:50-57`
- Modify: `app/(admin)/layout.tsx:68-74`
- Modify: `app/page.tsx` (`SCREENS` บรรทัด 17-22 · บรรทัด tech stack · บรรทัด 102-104)
- Modify: `lib/i18n/vi.ts` · `lib/i18n/en.ts` (ลบคีย์)

**Interfaces:** Consumes — `viKeys` `viRecord` `enRecord` `check` ใน smoke-i18n

- [ ] **Step 1: เขียนเคสที่ต้องพังก่อน** — ต่อท้ายหัวข้อ 9:

```ts
  /**
   * ฟีเจอร์ที่ยังไม่ทำ = ซ่อน ไม่เขียนบอกบนจอ · ข้อมูลภายในไม่ขึ้นจอทำงาน (spec หัวข้อ 2 และ 4)
   * รายการของที่ยังไม่ทำอยู่ที่ docs/admin/spec-vs-current.md ไม่ใช่บนจอ
   */
  const removedKeys = [
    "pos.module.todo",
    "pos.module.inventory",
    "pos.module.checkout",
    "pos.module.checkoutHint",
    "admin.nav.notBuilt",
    "admin.nav.notBuiltList",
    "admin.dash.notYet",
    "admin.reports.notYet",
    "pos.map.footer",
    "shift.noRefunds",
    "pos.header.code",
    "pos.subtitle.qr",
    "admin.access.full",
    "dev.chapters",
  ];
  const stillThere = removedKeys.filter((key) => key in viRecord || key in enRecord);
  check("คีย์ข้อความ dev/ฟีเจอร์ที่ยังไม่ทำถูกลบครบ", stillThere.length === 0, stillThere.join(", "));

  const chapterWord = [...viKeys.map((k) => [k, viRecord[k]]), ...enKeys.map((k) => [k, enRecord[k]])]
    .filter(([, text]) => /chương|chapter|\bch\. ?\d/i.test(text))
    .map(([key]) => key);
  check("ไม่มีเลขบทของ e-book เหลือในข้อความ", chapterWord.length === 0, chapterWord.join(", "));
```

- [ ] **Step 2:** `npm run smoke:i18n` → Expected: FAIL 2 เคสใหม่
- [ ] **Step 3: ลบคีย์ทั้ง 14 ตัวจาก `vi.ts` และ `en.ts`** แล้ว `npx tsc --noEmit` — ทุกจุดที่ tsc ฟ้องคือที่ต้องแก้ใน Step 4 (ใช้เป็นรายการตรวจ)
- [ ] **Step 4: แก้ไฟล์ใน `app/`**

`pos-sidebar.tsx` — ลบฟิลด์ `num` `todo` `hint` จาก type `Module` (และคอมเมนต์ของมัน) · ลบรายการ `03` และ `05` ออกจาก `MODULES` ·
ลบ `num:` ของทุกรายการ · ทั้งสองที่ที่ใช้ `key={module.num}` → `key={module.label}` · ลบ `<span>` ที่ render `{module.num}` สามที่ ·
กิ่งแถวจางเหลือแค่:

```tsx
                <div className="flex w-full items-baseline gap-3 px-4 py-3.5 opacity-40">
                  <span className="display text-[15px]">{t(module.label)}</span>
                  <span className="kicker ml-auto whitespace-nowrap">{t("pos.module.noAccess")}</span>
                </div>
```

`VISIBLE_MODULES` เหลือ `MODULES` ตรง ๆ ได้ (ทุกรายการมี `href` แล้ว) — เปลี่ยนเป็นใช้ `MODULES` และทำ `href` ใน type เป็น required ·
`barModules = MODULES.filter(isAllowed)` · `href={module.href}` (ไม่ต้อง `!`) · แก้คอมเมนต์หัวไฟล์/หัว `VISIBLE_MODULES` ที่พูดถึง "เลขบท"/"แถวยังอยู่ครบ"
ให้ตรงกับของจริง: "มีเฉพาะโมดูลที่กดได้ · ฟีเจอร์ใหม่เพิ่มแถวเมื่อมีหน้าแล้ว"

`admin-nav.tsx` — ลบกล่อง `<div …>` ท้ายแถบ (บรรทัด 135-142 รวมคอมเมนต์ `mt-auto`) · ปุ่มกลับ POS มี `mt-auto` ของตัวเองอยู่แล้ว

`admin/page.tsx` — ลบคอมเมนต์ + `<p className="kicker">{t("admin.dash.notYet")}</p>` (บรรทัด 224-228)

`admin/reports/page.tsx` — ลบคอมเมนต์ + `<p className="kicker">{t("admin.reports.notYet")}</p>` (บรรทัด 147-148)

`pos/page.tsx` — ลบ `<p className="kicker mt-auto">{t("pos.map.footer")}</p>`

`(pos)/layout.tsx` — ลบคอมเมนต์ "รหัสพนักงานซ้ำกับชื่อ…" + `<span>` ที่ render `pos.header.code`

`pos/table/[tableId]/page.tsx` — `subtitle` เหลือ:

```tsx
      subtitle={
        session
          ? `${tc("common.guests", session.pax)} · ${t("pos.subtitle.opened", {
              time: formatTime(session.openedAt, staff.branch.timezone),
            })}`
          : t("pos.subtitle.notOpen")
      }
```

`(admin)/layout.tsx` — แทน `<span>` ป้ายสิทธิ์ด้วย:

```tsx
          {/*
            ป้ายนี้ขึ้นเฉพาะคนที่ทำได้ไม่ครบ — คนที่กดปุ่มไม่เจอจะรู้ทันทีว่าเป็นเพราะสิทธิ์
            ไม่ใช่เพราะระบบเสีย · คนสิทธิ์เต็มไม่ต้องมีป้ายบอกว่า "ทำได้ทุกอย่าง"
          */}
          {canEditMenu(staff.role) ? null : (
            <span className="kicker hidden whitespace-nowrap sm:inline">
              {t("admin.access.soldOut")}
            </span>
          )}
```

`app/page.tsx` — ลบฟิลด์ `chapters` จาก type และทั้งสี่รายการของ `SCREENS` · ลบ `<p>` บรรทัด "Next.js 16.2 (App Router) + …" ·
ลบ `<span className="mt-auto pt-2 text-xs text-neutral-400">…dev.chapters…</span>`

- [ ] **Step 5:** `npm run smoke:i18n` → PASS ทั้งหมด · `npx tsc --noEmit` ผ่าน · `npx eslint app` 0 error
- [ ] **Step 6: ตรวจ HTML จริง** (build + start port 3002 — ทำใน Task 4 ได้ แต่ตรวจสามอย่างนี้ต้องมี):
  - `/pos` ด้วย cookie ของ `003` (SERVER): แถบข้างไม่มีเลข `01`… · แถวจอครัว/หลังร้านที่เข้าไม่ได้ขึ้น "Không có quyền"
  - `/admin/menu` ด้วย cookie ของ `003`: มีข้อความ `admin.access.soldOut` · ด้วย `001`: ไม่มี "Toàn quyền"
  - `/pos/table/<id>`: ไม่มี "QR " ใน subtitle
- [ ] **Step 7:** `git add -A app lib/i18n scripts/smoke-i18n.ts`

### Task 3: คำใบ้ล็อกอินทดลองหลัง `POS_DEMO_HINTS`

**Files:**
- Create: `components/demo-login-hint.tsx`
- Modify: `app/(pos)/pos/login/page.tsx:67-80` · `app/(kds)/kds/login/page.tsx:56-67` · `app/(admin)/admin/login/page.tsx:55-67`
- Modify: `.env.example` · `.env` (เครื่อง dev — ไม่อยู่ใน git)

**Interfaces:** Produces —
`demoHintsEnabled(): boolean` · `DemoLoginHint({ accounts }: { accounts: DemoAccount[] }): Promise<JSX | null>` ·
`type DemoAccount = { code: string; pin: string; role: StaffRole }`

- [ ] **Step 1: สร้าง `components/demo-login-hint.tsx`**

```tsx
import type { StaffRole } from "@/lib/generated/prisma/enums";
import { staffRoleKey } from "@/lib/rbac";
import { getT } from "@/lib/server/locale";

/**
 * คำใบ้รหัสทดลองบนหน้าล็อกอิน — เปิดด้วย env `POS_DEMO_HINTS=1` เท่านั้น
 *
 * ไม่ผูกกับ NODE_ENV เพราะวันสอบรันด้วย build จริงแต่ยังต้องบอกรหัสให้กรรมการ ·
 * deploy จริงแค่ไม่ตั้งตัวแปรนี้ · อ่านฝั่ง server เท่านั้น (ไม่ใช่ NEXT_PUBLIC_*)
 * ปิดแล้วรหัสต้องไม่อยู่ใน HTML เลย ไม่ใช่แค่ซ่อนด้วย CSS
 */
export function demoHintsEnabled(): boolean {
  return process.env.POS_DEMO_HINTS === "1";
}

export type DemoAccount = { code: string; pin: string; role: StaffRole };

export async function DemoLoginHint({ accounts }: { accounts: DemoAccount[] }) {
  if (!demoHintsEnabled()) return null;
  const { t } = await getT();

  return (
    <>
      <div className="kicker flex flex-wrap justify-between gap-3">
        <span>{t("login.devHint")}</span>
        {accounts.map((account) => (
          <span key={account.code}>
            {account.code} · {account.pin} {t(staffRoleKey(account.role))}
          </span>
        ))}
      </div>
      <div className="kicker flex flex-wrap justify-between gap-3">
        <span>{t("login.devDevice")}</span>
        <span>sen-vang · HQ · Q7</span>
      </div>
    </>
  );
}
```

(ถ้า `components/` ไม่มีไฟล์ใดเป็น async server component มาก่อน ให้ตรวจ `node_modules/next/dist/docs/` เรื่อง async server component ที่ถูก import จาก page — คาดว่าใช้ได้ตรง ๆ)

- [ ] **Step 2: หน้า POS** — แทนกล่องล่างทั้งกล่อง (`<div className="flex flex-col gap-3">` ที่มี `rule`) ด้วย:

```tsx
        {/* กล่องล่างมีแค่คำใบ้ทดลอง — ปิดแล้วไม่เหลือเส้นคั่นลอย ๆ */}
        {demoHintsEnabled() ? (
          <div className="flex flex-col gap-3">
            <div className="rule" />
            <DemoLoginHint
              accounts={[
                { code: "001", pin: "1234", role: "OWNER" },
                { code: "002", pin: "2345", role: "CASHIER" },
                { code: "003", pin: "3456", role: "SERVER" },
              ]}
            />
          </div>
        ) : null}
```

import `{ DemoLoginHint, demoHintsEnabled } from "@/components/demo-login-hint"` · ลบ `staffRoleKey` จาก import ถ้าไม่มีที่อื่นใช้

- [ ] **Step 3: หน้า KDS** — แบบเดียวกับ Step 2 ด้วย accounts `004 · 4567 · KITCHEN` และ `001 · 1234 · OWNER`
- [ ] **Step 4: หน้า admin** — กล่องล่างคง `rule` + `admin.login.auditNote` (ไม่ใช่ข้อความ dev) · แทนสอง `<div>` คำใบ้ด้วย
  `<DemoLoginHint accounts={[{ code: "001", pin: "1234", role: "OWNER" }, { code: "002", pin: "2345", role: "CASHIER" }]} />`
- [ ] **Step 5: env + ตรวจ**
  - `.env.example` เพิ่ม:
    ```
    # แสดงรหัสพนักงาน/PIN ทดลองบนหน้าล็อกอิน (เครื่อง dev และวันสาธิต) — deploy จริงห้ามตั้ง
    # POS_DEMO_HINTS="1"
    ```
  - `.env` ของเครื่องเพิ่ม `POS_DEMO_HINTS="1"`
  - `npm run build` · start สองรอบบน port 3002:
    `POS_DEMO_HINTS=0 npm run start -- -p 3002` → `curl -s localhost:3002/pos/login | grep -c 1234` = `0` (ทำซ้ำ `/kds/login` `/admin/login`) ·
    รอบปกติ (อ่าน `.env`) → เจอ `1234`
    (⚠ `next start` อ่าน `.env` เอง — env ในเชลล์ชนะค่าใน `.env` จึงใช้ `=0` ปิดได้)
- [ ] **Step 6:** `npx tsc --noEmit` · `npx eslint app components` · `git add components app .env.example`

### Task 4: กฎ + ตรวจทั้งหมด + รายงาน

**Files:** Modify `app/CLAUDE.md` · `CLAUDE.md` (§6 · §7) · Create `archive/report/2026-09-24-ui-cleanup-1.md`

- [ ] **Step 1: `app/CLAUDE.md`** — เพิ่มหัวข้อ "ข้อความบนจอ" (ถ้ามีข้อที่บอกให้ "เขียนบนจอตรง ๆ แทนคอลัมน์ 0" ให้แทนที่):
  - ฟีเจอร์ที่ยังไม่ทำ = ซ่อน ไม่เขียนบอกบนจอ (ไม่มีเลขบท ไม่มี "chưa có…") · รายการอยู่ที่ `docs/admin/spec-vs-current.md` · ยังห้ามคอลัมน์ที่เป็น 0 ตลอดกาล
  - ยกเว้นประกาศโหมดสาธิตของการรับเงิน (`bill.qrDemo*` · `receipt.demoNotice`)
  - รหัสพนักงาน · `tableCode` ไม่ขึ้นจอทำงาน (อยู่ในหน้าจัดการหลังร้าน)
  - คำศัพท์: nhà hàng/restaurant · hóa đơn/bill · phiếu/receipt · máy/device (ข้อยกเว้นกฎหมาย) — ตรึงด้วย `smoke:i18n` หัวข้อ 9
  - คำใบ้ล็อกอินทดลอง = `DemoLoginHint` + `POS_DEMO_HINTS=1`
- [ ] **Step 2: ด่านตรวจ** — `npx tsc --noEmit` · `npx eslint` · `npm run build` · smoke ทั้ง 19 ชุด (รวมตัวเลข PASS/FAIL)
- [ ] **Step 3: วัดจอสองภาษา** `npm run audit:screens` กับ build จริง (วิธีใน `scripts/CLAUDE.md`) — หน้าที่ต้องมี:
  `/pos` · `/pos/table/<id>` (มีบิล) · `/pos/shift` · `/admin` · `/admin/reports` · `/admin/menu` · `/pos/login` `/kds/login` `/admin/login` (ไม่มี cookie พนักงาน)
- [ ] **Step 4: ถ่ายภาพหน้าจอแล้วเปิดดูจริง** (`thesis weekly report/_tools/shoot.mjs`) 1440x900 + 390x844 ภาษา vi:
  แถบข้าง POS · ผังโต๊ะ (ไม่มี footer) · หัวหน้าโต๊ะ · หัวหลังร้าน `001` และ `003` · แถบข้างหลังร้าน · สรุปวันนี้ · รายงาน ·
  ล็อกอินสามจอทั้งเปิด/ปิดคำใบ้ (ดูว่าคอลัมน์ซ้ายไม่โหว่ผิดตาเมื่อปิด — ถ้าโหว่ บันทึกไว้เป็นงานของชิ้นที่ 4 ไม่แก้ layout ในชิ้นนี้)
- [ ] **Step 5: รายงาน** `archive/report/2026-09-24-ui-cleanup-1.md` (ไทย) · `CLAUDE.md` §6 (จำนวนเคส smoke ใหม่) · §7 (ชิ้นที่ 1 ✅ · ถัดไปชิ้นที่ 2 จอ POS พร้อมบั๊กข้อ 2-3 ของ handoff)
- [ ] **Step 6:** รายงานผู้ใช้ · ขอคำสั่ง commit/merge
