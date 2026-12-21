"""ตัดพื้นหลังรูปท็อปปิง (dev tool · 2026-12-21) — รันบนเครื่องนี้ ไม่ส่งรูปออกไปไหน

ใช้: python scripts/cutout-addons.py [โฟลเดอร์ต้นทาง]   (ตั้งต้น addon-photos/ · อยู่ใน .gitignore)
ต้องมี `pip install rembg` (ครั้งแรกโหลดโมเดล u2net ~170MB ลงเครื่อง)

ชื่อไฟล์เป็นชื่อเล่นที่บอกผู้ใช้ (egg.jpg · rice.png …) → แปลงเป็น Modifier.id ตาม NAMES ·
ไฟล์ที่ชื่อเป็น Modifier.id อยู่แล้วก็รับ · ผลลัพธ์ = PNG พื้นโปร่ง ครอบเฉพาะตัวอาหาร + ขอบเท่ากันสี่ด้าน
ไว้ที่ <ต้นทาง>/cutout/<Modifier.id>.png → นำเข้าต่อด้วย scripts/import-modifier-images.ts
"""

import sys
from pathlib import Path

from PIL import Image
from rembg import remove

NAMES = {
    "egg": "seed-mod-top-egg",
    "rice": "seed-mod-top-rice",
    "cheese": "seed-mod-top-cheese",
    "chicken": "seed-mod-top-chicken",
    "shrimp": "seed-mod-top-shrimp",
    "whipped": "seed-mod-dtop-whipped",
    "chocolate": "seed-mod-dtop-chocolate",
    "condensed": "seed-mod-dtop-condensed",
    "banana": "seed-mod-dtop-banana",
    "icecream": "seed-mod-dtop-icecream",
}

src = Path(sys.argv[1] if len(sys.argv) > 1 else "addon-photos")
out = src / "cutout"
out.mkdir(parents=True, exist_ok=True)

for path in sorted(src.iterdir()):
    if path.suffix.lower() not in {".jpg", ".jpeg", ".png", ".webp"}:
        continue
    modifier_id = NAMES.get(path.stem.lower(), path.stem)
    if not modifier_id.startswith("seed-mod-") and path.stem.lower() not in NAMES:
        print(f"SKIP  {path.name} — ไม่รู้ว่าเป็นท็อปปิงไหน")
        continue

    image = Image.open(path).convert("RGBA")
    image.thumbnail((1200, 1200))
    cut = remove(image)

    # ครอบเฉพาะส่วนที่ทึบ (alpha > 20) แล้ววางกลางผืนจัตุรัสโปร่ง เว้นขอบ 6%
    box = cut.getchannel("A").point(lambda a: 255 if a > 20 else 0).getbbox()
    if box is None:
        print(f"FAIL  {path.name} — ตัดแล้วไม่เหลืออะไร")
        continue
    cut = cut.crop(box)
    side = int(max(cut.size) * 1.12)
    canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    canvas.paste(cut, ((side - cut.width) // 2, (side - cut.height) // 2), cut)
    canvas.thumbnail((512, 512))
    canvas.save(out / f"{modifier_id}.png")
    print(f"OK    {path.name} -> cutout/{modifier_id}.png")
