/**
 * "Hard question" shorts (marketing strategy, Dec 2026): one seller question answered in
 * about 50 to 60 seconds, vertical 1080x1920, English and Urdu, narrated scene by scene.
 *
 *   question -> pain -> answer steps (2 to 4) -> proof (a live rule) -> one action
 *
 * Pure: script in, scene list and timing out; unit tested.
 */
import { FPS, VOICE_LEAD, VOICE_TAIL } from "./timeline.ts";

export type ShortLang = "en" | "ur";

/** The words for one language. Every claim must be true on the live platform that week. */
export interface ShortScript {
  readonly question: string;
  readonly pain: string;
  readonly steps: readonly string[];
  readonly proof: { readonly title: string; readonly value: string; readonly note: string };
  readonly cta: string;
}

/** One file in content/shorts: both languages of one question. */
export interface ShortFile {
  readonly slug: string;
  readonly number: number;
  readonly musicFile: string;
  readonly en: ShortScript;
  readonly ur: ShortScript;
}

export type ShortScene = "question" | "pain" | "step" | "proof" | "cta";

export interface ShortSegment {
  readonly scene: ShortScene;
  readonly index: number;
  /** What is spoken; on screen the same words are shown. */
  readonly text: string;
  readonly file: string | null;
  readonly frames: number;
}

// A type (not an interface) so Remotion accepts it as composition props.
export type ShortProps = {
  readonly lang: ShortLang;
  readonly number: number;
  readonly slug: string;
  readonly script: ShortScript;
  readonly musicFile: string;
  readonly segments: readonly ShortSegment[];
};

/** Minimum scene lengths (frames) so every line can be read with the sound off. */
export const SHORT_MIN = { question: 105, pain: 120, step: 105, proof: 150, cta: 180 } as const;

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Checks a script file; returns the problems (empty = fine). */
export function checkShortFile(f: unknown): string[] {
  const p: string[] = [];
  const o = f as Partial<ShortFile> | null;
  if (!o || typeof o !== "object") return ["not an object"];
  if (typeof o.slug !== "string" || !SLUG.test(o.slug))
    p.push("slug must be lower-case words with dashes");
  if (!Number.isInteger(o.number) || (o.number ?? 0) < 1) p.push("number must be 1 or more");
  if (typeof o.musicFile !== "string" || !o.musicFile.startsWith("music/"))
    p.push("musicFile must be in music/");
  for (const lang of ["en", "ur"] as const) {
    const s = o[lang];
    if (!s) {
      p.push(`${lang}: missing`);
      continue;
    }
    const lines = [
      s.question,
      s.pain,
      ...(s.steps ?? []),
      s.proof?.title,
      s.proof?.value,
      s.proof?.note,
      s.cta,
    ];
    if (lines.some((l) => typeof l !== "string" || !l.trim()))
      p.push(`${lang}: every line must be filled`);
    if (!Array.isArray(s.steps) || s.steps.length < 2 || s.steps.length > 4)
      p.push(`${lang}: 2 to 4 steps`);
    if (lines.some((l) => typeof l === "string" && l.length > 160))
      p.push(`${lang}: keep each line under 160 characters`);
    if (lang === "ur" && typeof s.question === "string" && !/[؀-ۿ]/.test(s.question))
      p.push("ur: question must be in Urdu script");
  }
  return p;
}

/** The lines to narrate, in scene order. */
export function shortSegments(s: ShortScript): ShortSegment[] {
  const seg = (scene: ShortScene, index: number, text: string): ShortSegment => ({
    scene,
    index,
    text: text.trim(),
    file: null,
    frames: 0,
  });
  return [
    seg("question", 0, s.question),
    seg("pain", 0, s.pain),
    ...s.steps.map((t, i) => seg("step", i, t)),
    seg("proof", 0, `${s.proof.title} ${s.proof.value}. ${s.proof.note}`),
    seg("cta", 0, s.cta),
  ];
}

export interface ShortTiming {
  readonly scenes: readonly {
    readonly scene: ShortScene;
    readonly index: number;
    readonly frames: number;
  }[];
  readonly total: number;
}

/** Each scene lasts as long as its own line (plus lead and tail), never less than its minimum. */
export function shortTiming(s: ShortScript, segments: readonly ShortSegment[] = []): ShortTiming {
  const clip = (scene: ShortScene, index: number) =>
    segments.find((x) => x.scene === scene && x.index === index && x.file)?.frames ?? 0;
  const fit = (min: number, c: number) =>
    c > 0 ? Math.max(min, VOICE_LEAD + c + VOICE_TAIL) : min;
  const scenes = [
    { scene: "question" as const, index: 0, frames: fit(SHORT_MIN.question, clip("question", 0)) },
    { scene: "pain" as const, index: 0, frames: fit(SHORT_MIN.pain, clip("pain", 0)) },
    ...s.steps.map((_, i) => ({
      scene: "step" as const,
      index: i,
      frames: fit(SHORT_MIN.step, clip("step", i)),
    })),
    { scene: "proof" as const, index: 0, frames: fit(SHORT_MIN.proof, clip("proof", 0)) },
    { scene: "cta" as const, index: 0, frames: fit(SHORT_MIN.cta, clip("cta", 0)) },
  ];
  return { scenes, total: scenes.reduce((a, b) => a + b.frames, 0) };
}

export const seconds = (frames: number) => Math.round((frames / FPS) * 10) / 10;

/** Fixed words on screen. */
export const SHORT_LABELS = {
  en: {
    series: (n: number) => `Hard question #${n}`,
    asks: "Sellers ask",
    answer: "Our answer",
    rule: "The rule, live today",
    ai: "AI-assisted voice",
  },
  ur: {
    series: (n: number) => `مشکل سوال نمبر ${n}`,
    asks: "سیلر پوچھتے ہیں",
    answer: "ہمارا جواب",
    rule: "آج کا لائیو اصول",
    ai: "AI آواز",
  },
} as const;
