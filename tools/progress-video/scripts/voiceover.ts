/**
 * Adds narration to a props file (ADR 0004, ADR 0010, T-104).
 *
 * Normal case: one clip per scene (hook, headline, each highlight, call to action), so the
 * renderer can time every scene to its own line and text and voice always match.
 * If the PR wrote its own "Voiceover:" line, that single clip is used instead.
 *
 * Providers are tried in order with fallback: Azure AI Speech (Urdu), Google Gemini,
 * ElevenLabs. Keys come only from GitHub secrets and are never logged.
 *   AZURE_SPEECH_KEY + AZURE_SPEECH_REGION (optional VOICE)
 *   GEMINI_API_KEY (optional GEMINI_TTS_MODEL, GEMINI_VOICE)
 *   ELEVENLABS_API_KEY + ELEVENLABS_VOICE_ID (optional ELEVENLABS_MODEL)
 *   Optional TTS_ORDER, e.g. "gemini,azure"
 *   Optional PROPS: the props file to narrate (default out/props.json); run once per language.
 * No provider configured: music only. If a line fails everywhere (e.g. the free voice tier is
 * used up for the day), the whole video falls back to music only: never half narrated, and
 * the build update still goes out.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ProgressProps } from "../src/props.ts";
import { providersFromEnv, synthesize, type SpeechLang } from "../src/tts.ts";

const dir = join(import.meta.dirname, "..");
const propsPath = join(dir, process.env.PROPS ?? "out/props.json");
const props = JSON.parse(readFileSync(propsPath, "utf8")) as ProgressProps;
const lang: SpeechLang = props.lang === "ur" ? "ur" : "en";
const providers = providersFromEnv(process.env);

// Recorded for the release notes, so anyone can see which voice was used.
const record = (who: string) => writeFileSync(join(dir, `out/voice-${lang}.txt`), who + "\n");

function done(msg: string): never {
  process.stdout.write(msg + "\n");
  process.exit(0);
}

mkdirSync(join(dir, "public/voice"), { recursive: true });
const base = `voice/update-${props.updateNumber}-${lang}`;
const used = new Set<string>();

async function speak(text: string, name: string): Promise<string | null> {
  const r = await synthesize(text, lang, providers, fetch);
  if (r.kind === "none-configured") return null;
  if (r.kind === "all-failed") {
    // Drop every clip so captions and sound never disagree; the update still renders.
    writeFileSync(
      propsPath,
      JSON.stringify({ ...props, voiceSegments: [], voiceoverFile: null }, null, 2),
    );
    record("none (voice service busy)");
    done(`Voice unavailable (${name}: ${r.failures.join("; ")}): music only.`);
  }
  for (const f of r.failures) process.stdout.write(`Fallback used after ${f}\n`);
  used.add(r.provider);
  const file = `${base}-${name}.${r.audio.ext}`;
  writeFileSync(join(dir, "public", file), r.audio.bytes);
  return file;
}

const segments = props.voiceSegments ?? [];
if (segments.length) {
  const voiced = [];
  for (const s of segments) {
    const file = await speak(s.text, `${s.scene}-${s.index}`);
    if (file === null) {
      record("none (music only)");
      done("No voice provider configured: music only.");
    }
    voiced.push({ ...s, file });
  }
  writeFileSync(propsPath, JSON.stringify({ ...props, voiceSegments: voiced }, null, 2));
  record([...used].join(", "));
  done(`Narration ready per scene (${lang}, ${voiced.length} lines, ${[...used].join(", ")}).`);
}

if (!props.voiceoverText) done("No narration text: music only.");
const file = await speak(props.voiceoverText, "all");
if (file === null) {
  record("none (music only)");
  done("No voice provider configured: music only.");
}
writeFileSync(propsPath, JSON.stringify({ ...props, voiceoverFile: file }, null, 2));
record([...used].join(", "));
done(`Narration ready (${lang}, ${[...used].join(", ")}).`);
