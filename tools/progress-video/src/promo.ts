/**
 * Promo videos (Dec 2026): short vertical films in the "build in public" style the founder
 * chose — dark cinematic background, big kinetic captions word by word, real app screens as
 * floating cards, an Urdu voice per beat, and a clear end card.
 *
 *   journey  — "Day N" of building Raftaar: what was built, what is next
 *   test     — "Production ready?": how real users break software and what we did about it
 *   teaser   — "Coming soon": music only, flash cuts, no voice
 *
 * Captions are Roman Urdu (how people type on TikTok/Reels); the voice reads the Urdu-script
 * line. Pure: script in, beat timing out; unit tested.
 */
import { FPS, VOICE_LEAD, VOICE_TAIL } from "./timeline.ts";

export const PROMO_KINDS = [
  "title", // small line + big word(s)
  "screen", // caption + a real app screen as a floating card
  "chips", // caption + up to 4 pills
  "terminal", // test runner card: "N passed … production ready"
  "compare", // "jo maine socha" vs "jo nahi socha"
  "checklist", // card of ticked lines
  "keyfix", // same request twice -> one result
  "flash", // full-screen black or white card with one line (teaser)
  "search", // a search bar typing a phrase (teaser)
  "logo", // logo reveal
  "cities", // city names
  "end", // follow / website end card
] as const;
export type PromoKind = (typeof PROMO_KINDS)[number];

export const SCREENS = [
  "seller",
  "book",
  "parcels",
  "rider",
  "counter",
  "hub",
  "home",
  "track",
  "payouts",
  "labels",
] as const;
export type PromoScreen = (typeof SCREENS)[number];

export interface PromoBeat {
  readonly kind: PromoKind;
  /** Small line above (Roman Urdu or English). */
  readonly small?: string;
  /** The big words. */
  readonly big: string;
  /** One word of `big` to colour (brand orange). */
  readonly accent?: string;
  /** Small line below. */
  readonly sub?: string;
  readonly screen?: PromoScreen;
  readonly items?: readonly string[];
  /** Second list (compare: what we did not think of). */
  readonly items2?: readonly string[];
  /** flash: white or black card. */
  readonly tone?: "light" | "dark";
  /** Mascot mood shown with this beat, if any. */
  readonly mascot?: "happy" | "worried" | "proud";
  /** Urdu-script line the voice reads. Empty = no voice for this beat. */
  readonly voice?: string;
  /** Minimum length in frames (readable with sound off). */
  readonly min?: number;
}

export interface PromoFile {
  readonly slug: string;
  readonly title: string;
  readonly musicFile: string;
  readonly musicVolume?: number;
  /** Pill shown top-left on every content beat, e.g. "DAY 5 · BUILDING RAFTAAR". */
  readonly badge?: string;
  readonly beats: readonly PromoBeat[];
}

export interface PromoBeatTimed extends PromoBeat {
  readonly file: string | null;
  /** Voice clip length in frames; 0 when no clip. */
  readonly voiceFrames: number;
}

// A type (not an interface) so Remotion accepts it as composition props.
export type PromoProps = {
  readonly slug: string;
  readonly title: string;
  readonly musicFile: string;
  readonly musicVolume: number;
  /** Empty = no badge. */
  readonly badge: string;
  readonly beats: readonly PromoBeatTimed[];
};

const DEFAULT_MIN: Readonly<Record<PromoKind, number>> = {
  title: 60,
  screen: 90,
  chips: 84,
  terminal: 105,
  compare: 120,
  checklist: 120,
  keyfix: 105,
  flash: 36,
  search: 75,
  logo: 60,
  cities: 75,
  end: 120,
};

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const URDU = /[؀-ۿ]/;

/** Checks a promo file; returns the problems (empty = fine). */
export function checkPromoFile(f: unknown): string[] {
  const p: string[] = [];
  const o = f as Partial<PromoFile> | null;
  if (!o || typeof o !== "object") return ["not an object"];
  if (typeof o.slug !== "string" || !SLUG.test(o.slug)) p.push("slug");
  if (typeof o.title !== "string" || o.title.length < 3) p.push("title");
  if (typeof o.musicFile !== "string" || !o.musicFile.startsWith("music/")) p.push("musicFile");
  if (o.badge !== undefined && (typeof o.badge !== "string" || o.badge.length > 32))
    p.push("badge");
  if (!Array.isArray(o.beats) || o.beats.length < 3 || o.beats.length > 24) {
    p.push("beats: 3 to 24");
    return p;
  }
  o.beats.forEach((b, i) => {
    const at = `beat ${i + 1}`;
    if (!PROMO_KINDS.includes(b.kind)) p.push(`${at}: kind`);
    if (typeof b.big !== "string" || b.big.trim().length === 0 || b.big.length > 60)
      p.push(`${at}: big (1-60 chars)`);
    if (b.small !== undefined && b.small.length > 60) p.push(`${at}: small too long`);
    if (b.sub !== undefined && b.sub.length > 90) p.push(`${at}: sub too long`);
    if (b.accent !== undefined && !b.big.toUpperCase().includes(b.accent.toUpperCase()))
      p.push(`${at}: accent must be a word of big`);
    if (b.kind === "screen" && !SCREENS.includes(b.screen as PromoScreen)) p.push(`${at}: screen`);
    if (["chips", "checklist", "compare"].includes(b.kind) && !(b.items && b.items.length > 0))
      p.push(`${at}: items`);
    if (b.items && b.items.length > 8) p.push(`${at}: at most 8 items`);
    if (b.kind === "compare" && !(b.items2 && b.items2.length > 0)) p.push(`${at}: items2`);
    if (b.voice && !URDU.test(b.voice)) p.push(`${at}: voice must be Urdu script`);
    if (b.voice && b.voice.length > 220) p.push(`${at}: voice too long`);
  });
  if (o.beats[o.beats.length - 1]?.kind !== "end" && o.beats[o.beats.length - 1]?.kind !== "logo")
    p.push("last beat must be end or logo");
  return p;
}

/** Frames for one beat: long enough to read, and long enough for its voice. */
export function beatFrames(b: PromoBeat, voiceFrames: number): number {
  const min = b.min ?? DEFAULT_MIN[b.kind];
  const voiced = voiceFrames > 0 ? VOICE_LEAD + voiceFrames + VOICE_TAIL : 0;
  return Math.max(min, voiced);
}

export interface PromoTiming {
  readonly starts: readonly number[];
  readonly lengths: readonly number[];
  readonly total: number;
}

export function promoTiming(beats: readonly PromoBeatTimed[]): PromoTiming {
  const lengths = beats.map((b) => beatFrames(b, b.voiceFrames));
  const starts: number[] = [];
  let t = 0;
  for (const l of lengths) {
    starts.push(t);
    t += l;
  }
  return { starts, lengths, total: t };
}

/** Beats with no voice yet (before narration is made). */
export function unvoiced(f: PromoFile): PromoBeatTimed[] {
  return f.beats.map((b) => ({ ...b, file: null, voiceFrames: 0 }));
}

export function seconds(frames: number): number {
  return Math.round((frames / FPS) * 10) / 10;
}
