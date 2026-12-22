/**
 * วาด element ที่อยู่บนจอลง canvas → รูป PNG (ปุ่มดาวน์โหลดบิลของหน้า DemoPay · 2026-12-22)
 *
 * ── ทำไมไม่ใช้ไลบรารี/ไม่สร้างรูปที่ server ─────────────────────────────────
 * · ใบเสร็จมี layout ชุดเดียว (`components/receipt-document.tsx`) — วาดจาก DOM ที่เบราว์เซอร์จัดไว้แล้ว
 *   จึงได้ใบเดียวกันเสมอ ไม่ต้องเขียนใบชุดที่สองให้ server
 * · ตัวหนังสือวาดด้วยเบราว์เซอร์เอง → วรรณยุกต์ลาว/เวียดนามวางถูกตำแหน่ง
 * · ไม่ใช้ SVG `foreignObject` เพราะ Safari ถือว่า canvas ปนเปื้อนแล้วส่งออกรูปไม่ได้
 *
 * รองรับเฉพาะของที่ใบเสร็จใช้: ข้อความ · เส้นขอบ · รูป · SVG (QR) — ไม่ใช่ตัวแปลง HTML ทั่วไป
 */
export async function elementToPng(root: HTMLElement, scale = 3): Promise<Blob> {
  await document.fonts.ready;

  const origin = root.getBoundingClientRect();
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(origin.width * scale);
  canvas.height = Math.ceil(origin.height * scale);

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("canvas 2d unavailable");
  }

  ctx.scale(scale, scale);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, origin.width, origin.height);
  ctx.translate(-origin.left, -origin.top);

  await paint(root, ctx);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("canvas export failed"))), "image/png");
  });
}

async function paint(element: Element, ctx: CanvasRenderingContext2D): Promise<void> {
  const style = getComputedStyle(element);
  const box = element.getBoundingClientRect();

  if (style.display === "none" || style.visibility === "hidden") {
    return;
  }

  if (element instanceof HTMLImageElement) {
    await element.decode();
    ctx.drawImage(element, box.left, box.top, box.width, box.height);
    return;
  }

  if (element instanceof SVGSVGElement) {
    ctx.drawImage(await svgToImage(element, box), box.left, box.top, box.width, box.height);
    return;
  }

  paintBorder(style, box, ctx);

  for (const node of element.childNodes) {
    if (node instanceof Element) {
      await paint(node, ctx);
    } else if (node instanceof Text) {
      paintText(node, style, ctx);
    }
  }
}

function paintBorder(style: CSSStyleDeclaration, box: DOMRect, ctx: CanvasRenderingContext2D) {
  const top = parseFloat(style.borderTopWidth);
  if (!(top > 0) || style.borderTopStyle === "none") {
    return;
  }

  ctx.save();
  ctx.strokeStyle = style.borderTopColor;
  ctx.lineWidth = top;
  ctx.setLineDash(style.borderTopStyle === "dashed" ? [3, 3] : []);
  ctx.beginPath();

  if (parseFloat(style.borderBottomWidth) > 0) {
    // กรอบเต็ม (ป้าย "สำเนา")
    const radius = Math.min(parseFloat(style.borderTopLeftRadius) || 0, box.height / 2);
    ctx.roundRect(box.left + top / 2, box.top + top / 2, box.width - top, box.height - top, radius);
  } else {
    ctx.moveTo(box.left, box.top + top / 2);
    ctx.lineTo(box.right, box.top + top / 2);
  }

  ctx.stroke();
  ctx.restore();
}

/** แบ่งข้อความตามบรรทัดที่เบราว์เซอร์ตัดไว้จริง (ดูจากตำแหน่งของแต่ละตัวอักษร) แล้ววาดทีละบรรทัด */
function paintText(node: Text, style: CSSStyleDeclaration, ctx: CanvasRenderingContext2D) {
  const range = document.createRange();
  const lines: { text: string; left: number; top: number }[] = [];
  let offset = 0;

  for (const char of splitGraphemes(node.data)) {
    range.setStart(node, offset);
    range.setEnd(node, offset + char.length);
    offset += char.length;

    const rect = range.getClientRects()[0];
    if (!rect || rect.width === 0) {
      continue; // ช่องว่างที่ถูกยุบ/ขึ้นบรรทัดใหม่
    }

    const line = lines.at(-1);
    if (line && Math.abs(line.top - rect.top) < rect.height / 2) {
      line.text += char;
    } else {
      lines.push({ text: char, left: rect.left, top: rect.top });
    }
  }

  ctx.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  ctx.fillStyle = style.color;
  ctx.textBaseline = "alphabetic";

  for (const line of lines) {
    const text = line.text.replace(/\s+/g, " ");
    ctx.fillText(
      style.textTransform === "uppercase" ? text.toUpperCase() : text,
      line.left,
      line.top + ctx.measureText(text).fontBoundingBoxAscent,
    );
  }
}

function splitGraphemes(text: string): string[] {
  return "Segmenter" in Intl
    ? Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text), (part) => part.segment)
    : Array.from(text);
}

async function svgToImage(svg: SVGSVGElement, box: DOMRect): Promise<HTMLImageElement> {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  // Firefox/Safari ไม่วาด SVG ที่ไม่ได้บอกขนาด
  copy.setAttribute("width", String(box.width * 4));
  copy.setAttribute("height", String(box.height * 4));

  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`;
  await image.decode();
  return image;
}
