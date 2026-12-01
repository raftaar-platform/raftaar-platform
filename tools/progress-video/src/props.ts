/**
 * Turns a merged pull request into safe, short video copy.
 *
 * Public videos must never reveal code, schema, file paths, keys or security
 * details (Spec 8.2). Everything that reaches the video goes through `sanitize`.
 */

import { segmentsFor, type VoiceSegment } from "./timeline.ts";

// A type alias (not an interface) so Remotion can treat it as a props record.
export type ProgressProps = {
  readonly updateNumber: number;
  readonly taskId: string;
  readonly headline: string;
  readonly highlights: readonly string[];
  readonly testsPassed: number;
  readonly dateLabel: string;
  /** Track from the founder's library and where its 16 s cut starts. */
  readonly musicFile: string;
  readonly musicStartSeconds: number;
  /** First 2 s on screen: the reason to keep watching. */
  readonly hook: string;
  /** Last screen: one clear action for the viewer. */
  readonly cta: string;
  /**
   * Narration in the video's language: the PR's "Voiceover:" line in that language's section,
   * or else built from the hook, highlights and call to action (T-101). Empty = music only.
   */
  readonly voiceoverText: string;
  /** Rendered narration in public/, or null when no voice was generated. */
  readonly voiceoverFile: string | null;
  /**
   * Narration per scene (T-104): each line is spoken during its own scene, so text and voice
   * match. Empty when the PR gives its own single "Voiceover:" line.
   */
  readonly voiceSegments: readonly VoiceSegment[];
  /** Platform progress shown as a bar; 0 total = hidden. */
  readonly tasksDone: number;
  readonly tasksTotal: number;
  /** Video language (T-096): "ur" renders right-to-left in Nastaliq. */
  readonly lang: Lang;
};

export type Lang = "en" | "ur";

export interface MergedPullRequest {
  readonly number: number;
  readonly title: string;
  readonly body: string;
  readonly mergedAt: string;
}

const MAX_HEADLINE = 70;
const MAX_HIGHLIGHT = 64;
const MAX_HIGHLIGHTS = 4;

/** Words that must never appear in public copy. */
const BLOCKED = [
  /secret/i,
  /password/i,
  /token/i,
  /api[ _-]?key/i,
  /service[_ ]role/i,
  /private key/i,
  /\bsql\b/i,
  /\brls\b/i,
  /schema/i,
  /migration/i,
  /security definer/i,
  /vault/i,
  /supabase/i,
  /postgres/i,
  /\bjwt\b/i,
  /exploit/i,
  /vulnerab/i,
  /bypass/i,
];

/** Remove code, paths and markdown noise; return null if the line is unsafe. */
export function sanitize(line: string, max: number): string | null {
  let s = line
    .replace(/`[^`]*`/g, "") // inline code
    .replace(/\[[^\]]*\]\([^)]*\)/g, "") // links
    .replace(/https?:\/\/\S+/g, "")
    .replace(/(?:^|\s)[\w.-]*\/[\w./-]+/g, " ") // file paths
    .replace(/\b[a-z]+_[a-z_]+\b/g, "") // snake_case identifiers
    .replace(/[*_#>]/g, "")
    .replace(/^\s*[-+]\s*/, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  if (s.length < 8) return null;
  if (BLOCKED.some((re) => re.test(s))) return null;
  if (s.length > max) s = s.slice(0, max - 1).replace(/\s+\S*$/, "") + "…";
  return s;
}

/**
 * The founder's music library (tools/progress-video/public/music). For each track we
 * keep the sections that suit a 16 s cut, found by loudness analysis: the calm build
 * near the start and the high-energy stretches.
 */
export interface MusicTrack {
  readonly file: string;
  readonly title: string;
  readonly durationSeconds: number;
  readonly starts: readonly number[];
}

/**
 * Never use these again (founder, 30 Nov 2026): "short-jingle" was a personal WhatsApp audio
 * shared by mistake, not brand music. Removed from the repository; a test keeps it out.
 */
export const BANNED_AUDIO: readonly string[] = ["short-jingle", "whatsapp", "ptt-", "aud-"];

export const MUSIC_LIBRARY: readonly MusicTrack[] = [
  {
    file: "music/the-final-mile.mp3",
    title: "The Final Mile",
    durationSeconds: 173.7,
    starts: [0, 50, 115, 135],
  },
  {
    file: "music/manzil-qareeb-hai.mp3",
    title: "Manzil Qareeb Hai",
    durationSeconds: 178.4,
    starts: [45, 130, 55, 140],
  },
  {
    file: "music/raftaar-theme.mp3",
    title: "Raftaar Theme",
    durationSeconds: 170.1,
    starts: [25, 125, 65, 30],
  },
  {
    file: "music/sar-aankhon-par.mp3",
    title: "Sar Aankhon Par",
    durationSeconds: 160.3,
    starts: [90, 40, 100, 10],
  },
  {
    file: "music/sirf-hum-aur-aap.mp3",
    title: "Sirf Hum Aur Aap",
    durationSeconds: 176.8,
    starts: [105, 30, 120, 35],
  },
];

export interface MusicChoice {
  readonly file: string;
  readonly startSeconds: number;
}

/** Round-robin over tracks, then over each track's sections, so consecutive videos differ. */
export function musicFor(updateNumber: number): MusicChoice {
  const n = Math.max(0, Math.trunc(updateNumber) - 1);
  const track = MUSIC_LIBRARY[n % MUSIC_LIBRARY.length] ?? MUSIC_LIBRARY[0];
  if (!track) return { file: "music/the-final-mile.mp3", startSeconds: 0 };
  const round = Math.floor(n / MUSIC_LIBRARY.length);
  return { file: track.file, startSeconds: track.starts[round % track.starts.length] ?? 0 };
}

const TASK_RE = /\bT-(\d{3})\b/;

/** Plain-language headline from a Conventional Commit style title. */
export function headlineFrom(title: string): string {
  const noPrefix = title
    .replace(/^\w+(\([^)]*\))?!?:\s*/, "")
    .replace(TASK_RE, "")
    .trim();
  const clean = sanitize(noPrefix.replace(/^[-–—\s]+/, ""), MAX_HEADLINE);
  return clean ?? "New progress on the Raftaar platform";
}

/** The "## Public update" section of a PR body: the only text allowed into videos. */
export function publicSection(body: string): string {
  const m = /^##\s*Public update\s*$([\s\S]*?)(?=^##\s|(?![\s\S]))/im.exec(body);
  return m?.[1] ?? "";
}

/** "## Public update (Urdu)": the Urdu copy for the Urdu video (T-096). */
export function urduSection(body: string): string {
  const m = /^##\s*Public update \(Urdu\)\s*$([\s\S]*?)(?=^##\s|(?![\s\S]))/im.exec(body);
  return m?.[1] ?? "";
}

/** The public section for a language: English is the main one, Urdu its own section. */
export const sectionFor = (body: string, lang: Lang): string =>
  lang === "ur" ? urduSection(body) : publicSection(body);

/** True when the PR has enough Urdu copy (headline, hook and one bullet) for an Urdu video. */
export function hasUrdu(body: string): boolean {
  const sec = urduSection(body);
  return (
    /^\s*Headline:\s*\S/im.test(sec) && /^\s*Hook:\s*\S/im.test(sec) && /^\s*[-*]\s+\S/m.test(sec)
  );
}

export function highlightsFrom(body: string, lang: Lang = "en"): string[] {
  const out: string[] = [];
  let inCode = false;
  for (const raw of sectionFor(body, lang).split("\n")) {
    if (raw.trim().startsWith("```")) {
      inCode = !inCode;
      continue;
    }
    if (inCode || !/^\s*[-*]\s+/.test(raw)) continue;
    const s = sanitize(raw, MAX_HIGHLIGHT);
    if (s && !out.includes(s)) out.push(s);
    if (out.length === MAX_HIGHLIGHTS) break;
  }
  return out;
}

/** Optional "Headline: ..." line inside the public section. */
export function publicHeadline(body: string, lang: Lang = "en"): string | null {
  const m = /^\s*Headline:\s*(.+)$/im.exec(sectionFor(body, lang));
  return m?.[1] ? sanitize(m[1], MAX_HEADLINE) : null;
}

const MAX_HOOK = 60;
const MAX_CTA = 60;
/** About 15 s of Urdu speech at a natural pace. */
export const MAX_VOICEOVER = 240;

function labelled(body: string, label: string, max: number, lang: Lang = "en"): string | null {
  const m = new RegExp(`^\\s*${label}:\\s*(.+)$`, "im").exec(sectionFor(body, lang));
  return m?.[1] ? sanitize(m[1], max) : null;
}

export const publicHook = (body: string, lang: Lang = "en") =>
  labelled(body, "Hook", MAX_HOOK, lang);
export const publicCta = (body: string, lang: Lang = "en") => labelled(body, "CTA", MAX_CTA, lang);

/** Narration is never cut mid-sentence: too long means no voice, so the PR gets fixed. */
export function publicVoiceover(body: string, lang: Lang = "en"): string {
  const m = /^\s*Voiceover:\s*(.+)$/im.exec(sectionFor(body, lang));
  const raw = m?.[1]?.trim() ?? "";
  if (!raw || raw.length > MAX_VOICEOVER) return "";
  return sanitize(raw, MAX_VOICEOVER + 1) ?? "";
}

/**
 * Default narration from text already on screen (so it has passed the same safety filter):
 * hook, then as many highlights as fit, then the call to action. Whole sentences only.
 */
export function narrationFrom(
  hook: string,
  highlights: readonly string[],
  cta: string,
  lang: Lang = "en",
): string {
  const stop = lang === "ur" ? "۔" : ".";
  const end = (t: string) => {
    const x = t.trim();
    return /[.!?۔؟]$/.test(x) ? x : x + stop;
  };
  const parts = [end(hook)];
  const tail = end(cta);
  for (const h of highlights) {
    const next = [...parts, end(h), tail].join(" ");
    if (next.length > MAX_VOICEOVER) break;
    parts.push(end(h));
  }
  const text = [...parts, tail].join(" ");
  return text.length <= MAX_VOICEOVER ? text : parts.length ? (parts[0] ?? "") : "";
}

export const defaultCta = (updateNumber: number, lang: Lang = "en") =>
  lang === "ur"
    ? `اپڈیٹ نمبر ${updateNumber + 1} کے لیے فالو کریں`
    : `Follow for update #${updateNumber + 1}`;

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function buildProps(
  pr: MergedPullRequest,
  testsPassed: number,
  updateNumber: number,
  progress: { done: number; total: number } = { done: 0, total: 0 },
  lang: Lang = "en",
): ProgressProps {
  const task = TASK_RE.exec(pr.title)?.[0] ?? TASK_RE.exec(pr.body)?.[0] ?? "Update";
  const date = new Date(pr.mergedAt);
  const headline = capitalise(publicHeadline(pr.body, lang) ?? headlineFrom(pr.title));
  const hook = capitalise(publicHook(pr.body, lang) ?? headline);
  const cta = publicCta(pr.body, lang) ?? defaultCta(updateNumber, lang);
  const highlights = highlightsFrom(pr.body, lang);
  return {
    updateNumber,
    taskId: task,
    headline,
    highlights,
    testsPassed,
    dateLabel: date.toLocaleDateString(lang === "ur" ? "ur-PK" : "en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
    }),
    musicFile: musicFor(updateNumber).file,
    musicStartSeconds: musicFor(updateNumber).startSeconds,
    hook,
    cta,
    voiceoverText: publicVoiceover(pr.body, lang) || narrationFrom(hook, highlights, cta, lang),
    voiceoverFile: null,
    voiceSegments: publicVoiceover(pr.body, lang)
      ? []
      : segmentsFor({ hook, headline, highlights, cta }),
    tasksDone: Math.max(0, Math.trunc(progress.done)),
    tasksTotal: Math.max(0, Math.trunc(progress.total)),
    lang,
  };
}
