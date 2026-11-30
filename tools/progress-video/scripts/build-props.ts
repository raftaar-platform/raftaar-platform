/**
 * Builds out/props.json for the video from the merged PR (env vars set by CI).
 *   PR_NUMBER, PR_TITLE, PR_BODY_FILE, PR_MERGED_AT, UPDATE_NUMBER, TASKS_DONE, TASKS_TOTAL
 * Counts automated checks in the repo: unit tests (it/test calls) + SQL asserts.
 */
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildProps, hasUrdu, publicSection } from "../src/props.ts";

const root = join(import.meta.dirname, "../../..");

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

function countChecks(): number {
  let n = 0;
  for (const f of walk(root)) {
    if (/\.test\.ts$/.test(f)) n += (readFileSync(f, "utf8").match(/^\s*it\(/gm) ?? []).length;
    if (/\.test\.sql$/.test(f)) n += (readFileSync(f, "utf8").match(/^\s*assert\s/gm) ?? []).length;
  }
  return n;
}

const env = (k: string, d = "") => process.env[k] ?? d;
const body = env("PR_BODY_FILE") ? readFileSync(env("PR_BODY_FILE"), "utf8") : "";
const props = buildProps(
  {
    number: Number(env("PR_NUMBER", "0")),
    title: env("PR_TITLE", "Platform progress"),
    body,
    mergedAt: env("PR_MERGED_AT", new Date().toISOString()),
  },
  countChecks(),
  Number(env("UPDATE_NUMBER", env("PR_NUMBER", "1"))),
  { done: Number(env("TASKS_DONE", "0")), total: Number(env("TASKS_TOTAL", "0")) },
  env("VIDEO_LANG") === "ur" ? "ur" : "en",
);
mkdirSync(join(import.meta.dirname, "../out"), { recursive: true });
// No "## Public update" section (e.g. dependency bumps): no video.
const skip =
  publicSection(body)
    .trim()
    .replace(/^(Headline|Hook|CTA|Voiceover):\s*$/gim, "")
    .replace(/^-\s*$/gm, "")
    .trim() === "";
writeFileSync(join(import.meta.dirname, "../out/skip"), skip ? "true" : "false");
// The Urdu video needs its own Urdu copy in the PR; otherwise only the English one is made.
writeFileSync(join(import.meta.dirname, "../out/has-urdu"), hasUrdu(body) ? "true" : "false");
writeFileSync(join(import.meta.dirname, "../out/props.json"), JSON.stringify(props, null, 2));
process.stdout.write(JSON.stringify(props, null, 2) + "\n");
