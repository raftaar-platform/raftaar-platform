/**
 * Builds props and narration for every "hard question" short (content/shorts/*.json).
 * Output: out/short-<slug>-<lang>.json and public/voice/short-<slug>-<lang>-*.{mp3,wav}.
 * Same voice providers and fallback as the progress videos (ADR 0010); keys only from env.
 *   ONLY=<slug>  build one short
 *   LANGS=ur     languages to build (default: ur; English is kept in the scripts for later)
 * No provider configured: props are written without narration (music only).
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  checkShortFile,
  type ShortFile,
  type ShortLang,
  type ShortProps,
  shortSegments,
} from "../src/shorts.ts";
import { providersFromEnv, synthesize } from "../src/tts.ts";

const dir = join(import.meta.dirname, "..");
const providers = providersFromEnv(process.env);
mkdirSync(join(dir, "out"), { recursive: true });
mkdirSync(join(dir, "public/voice"), { recursive: true });

const files = readdirSync(join(dir, "content/shorts"))
  .filter((f) => f.endsWith(".json"))
  .sort();
const built: string[] = [];

for (const name of files) {
  const f = JSON.parse(readFileSync(join(dir, "content/shorts", name), "utf8")) as ShortFile;
  const problems = checkShortFile(f);
  if (problems.length) {
    process.stderr.write(`${name}: ${problems.join("; ")}\n`);
    process.exit(1);
  }
  if (process.env.ONLY && process.env.ONLY !== f.slug) continue;
  const langs = (process.env.LANGS ?? "ur")
    .split(",")
    .filter((l): l is ShortLang => l === "en" || l === "ur");
  for (const lang of langs) {
    const script = f[lang];
    const segments = [];
    for (const s of shortSegments(script)) {
      const r = await synthesize(s.text, lang, providers, fetch);
      if (r.kind === "none-configured") {
        segments.push(s);
        continue;
      }
      if (r.kind === "all-failed") {
        process.stderr.write(
          `${f.slug} ${lang}: all voice providers failed: ${r.failures.join("; ")}\n`,
        );
        process.exit(1);
      }
      const file = `voice/short-${f.slug}-${lang}-${s.scene}-${s.index}.${r.audio.ext}`;
      writeFileSync(join(dir, "public", file), r.audio.bytes);
      segments.push({ ...s, file });
    }
    const props: ShortProps = {
      lang,
      number: f.number,
      slug: f.slug,
      script,
      musicFile: f.musicFile,
      segments,
    };
    writeFileSync(join(dir, `out/short-${f.slug}-${lang}.json`), JSON.stringify(props, null, 2));
  }
  built.push(f.slug);
}
writeFileSync(join(dir, "out/shorts.txt"), built.join("\n") + "\n");
process.stdout.write(`Shorts ready: ${built.join(", ") || "none"}\n`);
