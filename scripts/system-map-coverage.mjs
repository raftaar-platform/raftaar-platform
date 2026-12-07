/* eslint-env node */
/* global URL, console */
// T-130: which database functions (docs/rpc-register.md) are not yet on any system map page.
// Informational only: prints coverage, never fails CI.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const register = readFileSync(join(root, "docs/rpc-register.md"), "utf8");
const names = [
  ...new Set([...register.matchAll(/^\|\s*`([a-z_][a-z0-9_]*)\(/gm)].map((m) => m[1])),
];
const dir = join(root, "docs/system-map");
const maps = readdirSync(dir)
  .filter((f) => f.endsWith(".md") && !f.startsWith("_"))
  .map((f) => readFileSync(join(dir, f), "utf8"))
  .join("\n");
const missing = names.filter((n) => !maps.includes(`${n}`));
const pct = names.length ? Math.round(((names.length - missing.length) / names.length) * 100) : 100;
console.warn(
  `System map covers ${names.length - missing.length}/${names.length} database functions (${pct}%).`,
);
if (missing.length) console.warn(`Not yet mapped: ${missing.join(", ")}`);
