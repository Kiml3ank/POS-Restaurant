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
