import "server-only";

import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";

import { DISH_LANGUAGES, MENU_TRANSLATION_MAX, type DishLanguage } from "@/lib/menu-i18n";
import { canEditMenu } from "@/lib/rbac";
import type { CurrentStaff } from "@/lib/server/staff-session";

/**
 * แปลชื่อ/คำอธิบายเมนูหนึ่งจานเป็นไทย · ลาว · จีนตัวย่อ · เกาหลี ด้วย Claude (feedback อาจารย์ 2026-11-07 ข้อ 5)
 *
 * ── ขอบเขต ───────────────────────────────────────────────────────────────
 * **ไม่เขียนฐานข้อมูล** — คืนข้อความให้ฟอร์มหลังร้านเติมลงช่อง เจ้าของแก้คำได้ แล้วกด "บันทึก"
 * ตามปกติ (`upsertMenuItem()` ตรวจสิทธิ์แถวเชน/ร้าน + AuditLog ที่นั่นเหมือนเดิม)
 * ลูกค้าจึงอ่านคำแปลที่ "เก็บไว้แล้ว" เสมอ ไม่รอ AI และไม่พังเมื่อ AI ล่ม
 *
 * ── ต้องมีกุญแจ ───────────────────────────────────────────────────────────
 * `ANTHROPIC_API_KEY` ใน `.env` — ไม่มี = `error.ai_not_configured` (ปุ่มยังกดได้ แต่บอกชัดว่าต้องตั้งค่า)
 * ค่าใช้จ่ายต่อจาน: ข้อความสั้น ~ไม่กี่ร้อย token
 *
 * ── โมเดล ─────────────────────────────────────────────────────────────────
 * Claude Opus 5.5 · effort `low` (งานแปลสั้น ไม่ต้องคิดลึก) · structured output (zod) ได้ JSON ตรงรูปเสมอ
 * · `fallbacks: "default"` — ถ้าตัวกรองความปลอดภัยปฏิเสธ (หายากมากกับชื่ออาหาร) API ส่งต่อโมเดลอื่นให้เอง
 */

const MODEL = "claude-opus-5-5";

const TranslationSchema = z.object({
  name: z.string(),
  /** ว่าง = จานนี้ไม่มีคำอธิบาย */
  description: z.string(),
});

const DishTranslationSchema = z.object({
  th: TranslationSchema,
  lo: TranslationSchema,
  zh: TranslationSchema,
  ko: TranslationSchema,
});

export type DishTranslationDraft = Record<DishLanguage, { name: string; description: string }>;

export type DishTranslateResult =
  | { ok: true; data: DishTranslationDraft }
  | {
      ok: false;
      errorKey: "error.cannot_edit_item" | "error.ai_not_configured" | "error.ai_name_required" | "error.ai_translate_failed";
    };

const SYSTEM_PROMPT = `You translate restaurant menu items for foreign customers reading a QR-code menu on their phone.
Translate the dish name and description into Thai (th), Lao (lo), Simplified Chinese (zh) and Korean (ko).
- Names: short and natural, the way a local menu in that country would write the dish. Keep well-known dish names (e.g. phở, bánh mì) recognisable; you may add a few words saying what it is.
- Descriptions: faithful and concise; do not invent ingredients. If the source description is empty, return an empty string.
- Use only each language's own script (Lao script for Lao, not Thai).`;

export async function translateDish(
  staff: CurrentStaff,
  input: { name: string; description: string | null },
): Promise<DishTranslateResult> {
  // ซ่อนปุ่มไม่ใช่การกันสิทธิ์ — action ถูกยิงตรงได้ และการเรียก AI มีค่าใช้จ่าย
  if (!canEditMenu(staff.role)) {
    return { ok: false, errorKey: "error.cannot_edit_item" };
  }

  const name = input.name.trim().slice(0, MENU_TRANSLATION_MAX.name);
  const description = (input.description ?? "").trim().slice(0, MENU_TRANSLATION_MAX.description);

  if (!name) {
    return { ok: false, errorKey: "error.ai_name_required" };
  }

  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) {
    return { ok: false, errorKey: "error.ai_not_configured" };
  }

  const client = new Anthropic({ timeout: 60_000, maxRetries: 1 });

  try {
    const response = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: 4000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: SYSTEM_PROMPT,
      output_config: { effort: "low", format: betaZodOutputFormat(DishTranslationSchema) },
      messages: [
        {
          role: "user",
          content: JSON.stringify({ language: "Vietnamese", name, description }),
        },
      ],
    });

    if (response.stop_reason === "refusal" || !response.parsed_output) {
      console.error("[dish-translate] no usable output", response.stop_reason, response.stop_details);
      return { ok: false, errorKey: "error.ai_translate_failed" };
    }

    const parsed = response.parsed_output;
    const data = Object.fromEntries(
      DISH_LANGUAGES.map((lang) => [
        lang,
        {
          name: parsed[lang].name.trim().slice(0, MENU_TRANSLATION_MAX.name),
          description: parsed[lang].description.trim().slice(0, MENU_TRANSLATION_MAX.description),
        },
      ]),
    ) as DishTranslationDraft;

    return { ok: true, data };
  } catch (error) {
    // กุญแจผิด → แจ้งว่ายังไม่ได้ตั้งค่า (คนแก้ได้คือคนตั้ง .env) · ที่เหลือ (429/5xx/เน็ต) = ลองใหม่ได้
    if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
      console.error("[dish-translate] auth error", error.status, error.message);
      return { ok: false, errorKey: "error.ai_not_configured" };
    }

    if (error instanceof Anthropic.APIError) {
      console.error("[dish-translate] API error", error.status, error.message);
    } else {
      console.error("[dish-translate] unexpected error", error);
    }

    return { ok: false, errorKey: "error.ai_translate_failed" };
  }
}
