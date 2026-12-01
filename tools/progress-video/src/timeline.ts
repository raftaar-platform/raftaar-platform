/**
 * Scene timing for a narrated video (T-104). Each spoken line belongs to one scene and the
 * scene lasts as long as its own clip, so the words on screen always match the voice:
 *
 *   hook  ->  headline  ->  one beat per highlight  ->  proof (no voice)  ->  outro (CTA)
 *
 * Pure: frame counts in, frame counts out; unit tested.
 */

export const FPS = 30;
/** Minimum scene lengths (frames) so text can be read even without a voice. */
export const SCENES = { hook: 84, headline: 90, beat: 54, proof: 90, outro: 210 } as const;
/** The voice starts this many frames into its scene, after the text has started to appear. */
export const VOICE_LEAD = 8;
/** Quiet frames after a line before the next scene cuts in. */
export const VOICE_TAIL = 12;

export type SceneKind = "hook" | "headline" | "beat" | "cta";

/** One narrated line: which scene, which highlight (for beats), the text and its clip. */
export interface VoiceSegment {
  readonly scene: SceneKind;
  readonly index: number;
  readonly text: string;
  readonly file: string | null;
  /** Clip length in frames, measured before rendering; 0 when there is no clip. */
  readonly frames: number;
}

export interface Timeline {
  readonly hook: number;
  readonly headline: number;
  readonly beats: readonly number[];
  readonly proof: number;
  readonly outro: number;
  readonly total: number;
}

const fit = (min: number, clip: number) =>
  clip > 0 ? Math.max(min, VOICE_LEAD + clip + VOICE_TAIL) : min;

/** Scene lengths for `beats` highlights (1 to 4) and the measured voice clips. */
export function timeline(beats: number, segments: readonly VoiceSegment[] = []): Timeline {
  const n = Math.min(4, Math.max(1, beats));
  const clip = (scene: SceneKind, index = 0) =>
    segments.find((s) => s.scene === scene && s.index === index && s.file)?.frames ?? 0;
  const hook = fit(SCENES.hook, clip("hook"));
  const headline = fit(SCENES.headline, clip("headline"));
  const beatLens = Array.from({ length: n }, (_, i) => fit(SCENES.beat, clip("beat", i)));
  const proof = SCENES.proof;
  const outro = fit(SCENES.outro, clip("cta"));
  const total = hook + headline + beatLens.reduce((a, b) => a + b, 0) + proof + outro;
  return { hook, headline, beats: beatLens, proof, outro, total };
}

/** The lines to narrate for a video, in scene order. Blank lines are skipped. */
export function segmentsFor(p: {
  readonly hook: string;
  readonly headline: string;
  readonly highlights: readonly string[];
  readonly cta: string;
}): VoiceSegment[] {
  const out: VoiceSegment[] = [];
  const add = (scene: SceneKind, index: number, text: string) => {
    const t = text.trim();
    if (t) out.push({ scene, index, text: t, file: null, frames: 0 });
  };
  add("hook", 0, p.hook);
  // The headline is skipped when it only repeats the hook (no headline given in the PR).
  if (p.headline.trim() !== p.hook.trim()) add("headline", 0, p.headline);
  p.highlights.slice(0, 4).forEach((h, i) => add("beat", i, h));
  add("cta", 0, p.cta);
  return out;
}
