"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";

import { useT } from "@/components/i18n-provider";

/**
 * เสียงเตือนเมื่อมีออร์เดอร์ใหม่ / ครัวรับออร์เดอร์ (feedback อาจารย์ 2026-11-07 ข้อ 3)
 *
 * ── ดังเมื่อไหร่ ──────────────────────────────────────────────────────────
 * server ส่ง `at` (epoch ms ของเหตุการณ์ล่าสุด · lib/server/order-alerts.ts) มากับทุกการ refresh
 * ดังเมื่อ `at` **มากกว่าค่าที่เคยเห็น** เท่านั้น — เปิดจอครั้งแรกไม่ดัง · ค่าเท่าเดิม/ลดลงไม่ดัง
 *
 * ── ทำไมสร้างเสียงเอง (Web Audio) ไม่ใช้ไฟล์ ───────────────────────────────
 * ไม่ต้องมีไฟล์เสียงในโปรเจกต์ ไม่มีเรื่องลิขสิทธิ์ และเล่นได้ทันทีไม่ต้องโหลด
 *
 * ── นโยบาย autoplay ของเบราว์เซอร์ ─────────────────────────────────────────
 * เบราว์เซอร์ไม่ยอมให้เล่นเสียงจนกว่าผู้ใช้จะแตะหน้าเว็บสักครั้ง → ปลดล็อก AudioContext
 * ตอนแตะ/กดแป้นครั้งแรก (พนักงานแตะจออยู่แล้วตลอดกะ · ลูกค้าแตะ "ส่ง" มาก่อนถึงหน้านี้)
 * · ⚠ **`pointerdown` จากนิ้วไม่นับเป็นการแตะ** (สเปก HTML: นับเฉพาะ pointerdown ของเมาส์ ·
 *   จอสัมผัสนับที่ pointerup/touchend/click) — เดิมฟังแค่ pointerdown → มือถือไม่เคยปลดล็อก
 *   เสียงเงียบทั้งกะ แต่บน PC ที่ใช้เมาส์ดังปกติ (เจอ 2026-11-08 · จอพนักงานเสิร์ฟบนมือถือ)
 * · ปลดล็อกแล้วเล่นเสียงเงียบหนึ่งครั้งในจังหวะแตะ — iOS บางรุ่นยอม resume แต่ไม่ออกเสียงจนกว่าจะมีเสียงแรกในจังหวะแตะ
 * AudioContext เป็นตัวเดียวทั้งแท็บ (ระดับโมดูล) จึงรอดข้ามการเปลี่ยนหน้าแบบ client
 *
 * ── ปิดเสียง ─────────────────────────────────────────────────────────────
 * เก็บใน localStorage ต่อเครื่อง (ความสะดวกของเครื่องนั้น ไม่ใช่ข้อมูลร้าน) · อ่านไม่ได้ = เปิดเสียง
 */

const MUTED_KEY = "pos_order_chime_muted";
const MUTED_EVENT = "pos-order-chime-muted";

let audioContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (audioContext) {
    return audioContext;
  }

  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

  if (!Ctor) {
    return null;
  }

  audioContext = new Ctor();
  return audioContext;
}

/** event ที่เบราว์เซอร์นับเป็น "ผู้ใช้แตะ" ทั้งเมาส์และนิ้ว (pointerdown ไว้สำหรับเมาส์) */
const UNLOCK_EVENTS = ["pointerdown", "pointerup", "touchend", "click", "keydown"] as const;

function unlockAudio() {
  const ctx = getAudioContext();

  if (!ctx || ctx.state === "running") {
    return;
  }

  void ctx.resume().catch(() => {});

  // เสียงเงียบสั้น ๆ ในจังหวะแตะ — ปลดล็อก iOS ให้เด็ดขาด
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  gain.gain.value = 0;
  oscillator.connect(gain).connect(ctx.destination);
  oscillator.start();
  oscillator.stop(ctx.currentTime + 0.01);
}

type ChimeTone = "order" | "ready";

/**
 * order = "ติ๊ง-ต่อง" สองโน้ต (ออร์เดอร์ใหม่ · ครัวรับ) · ready = สามโน้ตไล่ขึ้น + สั่น (อาหารพร้อมเสิร์ฟ · จอพนักงานเสิร์ฟ)
 * เสียงต่างกันเพื่อให้คนที่ถือเครื่องเดียวกันแยกออกว่า "มีของเข้า" หรือ "มีของต้องยก"
 */
function playChime(tone: ChimeTone) {
  // สั่นก่อนตรวจเสียง — เครื่องที่เสียงยังไม่ปลดล็อก (หรือ iPhone ปิดเสียงด้วยสวิตช์) อย่างน้อยยังสั่น (Android)
  if (tone === "ready" && typeof navigator.vibrate === "function") {
    try {
      navigator.vibrate([250, 120, 250]);
    } catch {
      // ยังไม่เคยแตะ = เบราว์เซอร์ไม่ให้สั่น — ไม่ใช่เรื่องร้ายแรง
    }
  }

  const ctx = getAudioContext();

  if (!ctx || ctx.state !== "running") {
    return;
  }

  const notes: Array<[frequency: number, offset: number]> =
    tone === "ready"
      ? [
          [988, 0],
          [1319, 0.15],
          [1568, 0.3],
        ]
      : [
          [880, 0],
          [1320, 0.16],
        ];

  for (const [frequency, offset] of notes) {
    const start = ctx.currentTime + offset;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();

    oscillator.type = "sine";
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.35, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.3);

    oscillator.connect(gain).connect(ctx.destination);
    oscillator.start(start);
    oscillator.stop(start + 0.32);
  }
}

function readMuted(): boolean {
  try {
    return window.localStorage.getItem(MUTED_KEY) === "1";
  } catch {
    return false;
  }
}

function writeMuted(muted: boolean) {
  try {
    window.localStorage.setItem(MUTED_KEY, muted ? "1" : "0");
  } catch {
    // เก็บไม่ได้ (โหมดส่วนตัว) — ยังสลับได้ในแท็บนี้ผ่าน event ด้านล่าง แค่ไม่จำข้ามการเปิดใหม่
  }

  window.dispatchEvent(new Event(MUTED_EVENT));
}

function subscribeMuted(onChange: () => void) {
  window.addEventListener(MUTED_EVENT, onChange);
  window.addEventListener("storage", onChange);

  return () => {
    window.removeEventListener(MUTED_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function OrderChime({
  at,
  showToggle = false,
  tone = "order",
}: {
  /** epoch ms ของเหตุการณ์ล่าสุด — null = ยังไม่เคยมี */
  at: number | null;
  /** ปุ่มเปิด/ปิดเสียง (จอพนักงาน) · หน้าลูกค้าไม่มีปุ่ม */
  showToggle?: boolean;
  /** order = ออร์เดอร์ใหม่/ครัวรับ · ready = อาหารพร้อมเสิร์ฟ (สามโน้ต + สั่น) */
  tone?: ChimeTone;
}) {
  const { t } = useT();
  // server render = เปิดเสียงเสมอ (ไม่รู้ localStorage) — ค่าจริงมาหลัง hydrate ไม่มี mismatch
  const muted = useSyncExternalStore(subscribeMuted, readMuted, () => false);
  const lastSeen = useRef(at);

  useEffect(() => {
    for (const type of UNLOCK_EVENTS) {
      window.addEventListener(type, unlockAudio, { passive: true });
    }

    return () => {
      for (const type of UNLOCK_EVENTS) {
        window.removeEventListener(type, unlockAudio);
      }
    };
  }, []);

  useEffect(() => {
    if (at === null || (lastSeen.current !== null && at <= lastSeen.current)) {
      return;
    }

    lastSeen.current = at;

    if (!muted) {
      playChime(tone);
    }
  }, [at, muted, tone]);

  if (!showToggle) {
    return null;
  }

  const label = muted ? t("sound.unmute") : t("sound.mute");

  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={!muted}
      title={label}
      onClick={() => {
        unlockAudio();
        writeMuted(!muted);
      }}
      className="grid size-[38px] flex-none place-items-center rounded-full border border-[var(--color-line)]"
    >
      <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
        <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" strokeLinecap="round" />
        {muted ? <path d="M3 3l18 18" strokeLinecap="round" /> : null}
      </svg>
    </button>
  );
}
