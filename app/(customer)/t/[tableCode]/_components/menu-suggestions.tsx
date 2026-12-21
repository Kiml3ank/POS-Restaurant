import Image from "next/image";
import Link from "next/link";

import type { Currency } from "@/lib/generated/prisma/enums";
import { PriceTag } from "@/components/price-tag";
import type { CustomerMenu } from "@/lib/server/menu";

type MenuCard = CustomerMenu[number]["items"][number];

/**
 * แถบแนะนำเมนูแนวนอน (ขั้นที่ 5a) — อยู่ใน <main> ที่เลื่อนได้ ไม่ fixed ห้ามบังปุ่มตะกร้า
 *
 * ไม่มีตัวเลขยอดขายบนการ์ด (ไม่เปิดยอดขายของร้านให้ลูกค้า) · ไม่มีปุ่มใส่ตะกร้า — ไปหน้ารายละเอียดเดิม
 * ว่าง = ไม่แสดงอะไรเลย
 */
export function SuggestionStrip({
  title,
  tableCode,
  currency,
  items,
}: {
  title: string;
  tableCode: string;
  currency: Currency;
  items: MenuCard[];
}) {
  if (items.length === 0) {
    return null;
  }

  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-semibold">{title}</h2>
      <ul className="flex gap-2 overflow-x-auto pb-1">
        {items.map((item) => (
          <li key={item.id} className="w-32 shrink-0">
            <Link
              href={`/t/${tableCode}/item/${item.id}`}
              transitionTypes={["nav-forward"]}
              className="flex h-full flex-col gap-1 rounded-xl border border-neutral-200 bg-white p-2"
            >
              {item.imageUrl ? (
                <Image src={item.imageUrl} alt="" width={112} height={72} className="h-18 w-full rounded-lg object-cover" />
              ) : null}
              <span className="line-clamp-2 text-sm font-medium">{item.name}</span>
              <span className="mt-auto text-sm text-neutral-600">
                <PriceTag
                  price={item.basePrice}
                  listPrice={item.listPrice}
                  promotionName={item.promotionName}
                  currency={currency}
                  align="start"
                />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
