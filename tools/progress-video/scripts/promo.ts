/**
 * Builds props (and Urdu narration, when a voice provider key is set) for every promo film in
 * content/promos/*.json. Output: out/promo-<slug>.json and public/voice/promo-<slug>-<n>.<ext>.
 *   ONLY=<slug>     build one film
 *   VOICE_GAP_MS=n  wait between voice requests (free tiers limit requests per minute)
 * No provider configured, or the free voice quota runs out: that film is written without
 * narration (captions + music; every line is on screen), so a film is never lost to a quota.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  checkPromoFile,
  type PromoBeatTimed,
  type PromoFile,
  type PromoProps,
} from "../src/promo.ts";
import { providersFromEnv, synthesize } from "../src/tts.ts";

const dir = join(import.meta.dirname, "..");
const providers = providersFromEnv(process.env);
mkdirSync(join(dir, "out"), { recursive: true });
mkdirSync(join(dir, "public/voice"), { recursive: true });

const built: string[] = [];
const gap = Number(process.env.VOICE_GAP_MS ?? 0);
let narrated = 0;
for (const name of readdirSync(join(dir, "content/promos"))
  .filter((f) => f.endsWith(".json"))
  .sort()) {
  const f = JSON.parse(readFileSync(join(dir, "content/promos", name), "utf8")) as PromoFile;
  const problems = checkPromoFile(f);
  if (problems.length) {
    process.stderr.write(`${name}: ${problems.join("; ")}\n`);
    process.exit(1);
  }
  if (process.env.ONLY && process.env.ONLY !== f.slug) continue;
  let beats: PromoBeatTimed[] = [];
  let voiceOk = true;
  for (const [i, b] of f.beats.entries()) {
    if (!b.voice || !voiceOk) {
      beats.push({ ...b, file: null, voiceFrames: 0 });
      continue;
    }
    if (gap > 0 && narrated > 0) await new Promise((r) => setTimeout(r, gap));
    const r = await synthesize(b.voice, "ur", providers, fetch);
    if (r.kind === "none-configured") {
      beats.push({ ...b, file: null, voiceFrames: 0 });
      continue;
    }
    if (r.kind === "all-failed") {
      // Half a voice is worse than none: the whole film goes out with captions and music.
      process.stderr.write(
        `::warning::${f.slug}: voice unavailable (${r.failures.join("; ")}); rendering without narration\n`,
      );
      voiceOk = false;
      beats = beats.map((x) => ({ ...x, file: null }));
      beats.push({ ...b, file: null, voiceFrames: 0 });
      continue;
    }
    narrated++;
    const file = `voice/promo-${f.slug}-${i + 1}.${r.audio.ext}`;
    writeFileSync(join(dir, "public", file), r.audio.bytes);
    beats.push({ ...b, file, voiceFrames: 0 });
  }
  const props: PromoProps = {
    slug: f.slug,
    title: f.title,
    musicFile: f.musicFile,
    musicVolume: f.musicVolume ?? 0.3,
    badge: f.badge ?? "",
    beats,
  };
  writeFileSync(join(dir, `out/promo-${f.slug}.json`), JSON.stringify(props, null, 2));
  built.push(f.slug);
}
writeFileSync(join(dir, "out/promos.txt"), built.join("\n") + "\n");
process.stdout.write(`Promos ready: ${built.join(", ") || "none"}\n`);
