/* eslint-env node */
/* global URL, console, process */
// T-015: every dependency named in a package.json must have a row in docs/dependencies.md.
// T-124: a row is keyed by package name. A version that differs from the row (e.g. a Dependabot
// bump) is only a warning; `node scripts/check-dependencies.mjs --fix` rewrites the versions.
import { readdirSync, readFileSync, existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const registerPath = join(root, "docs/dependencies.md");
let register = readFileSync(registerPath, "utf8");
const fix = process.argv.includes("--fix");
const ROW = /^(\|\s*)(\S+)(\s*\|\s*)(\S+)(\s*\|)/gm;
const listed = new Map([...register.matchAll(ROW)].map((m) => [m[2], m[4]]));
const drift = [];

const manifests = ["package.json"];
for (const dir of ["apps", "packages", "tools"]) {
  if (!existsSync(join(root, dir))) continue;
  for (const name of readdirSync(join(root, dir))) {
    const p = join(dir, name, "package.json");
    if (existsSync(join(root, p))) manifests.push(p);
  }
}

const missing = [];
for (const m of manifests) {
  const pkg = JSON.parse(readFileSync(join(root, m), "utf8"));
  for (const section of ["dependencies", "devDependencies"]) {
    for (const [name, version] of Object.entries(pkg[section] ?? {})) {
      if (String(version).startsWith("workspace:")) continue;
      if (!/^\d+\.\d+\.\d+$/.test(String(version)))
        missing.push(`${m}: ${name}@${version} is not pinned to an exact version`);
      else if (!listed.has(name))
        missing.push(`${m}: ${name}@${version} has no row in docs/dependencies.md`);
      else if (listed.get(name) !== version) drift.push([name, String(version)]);
    }
  }
}
if (drift.length && fix) {
  const want = new Map(drift);
  register = register.replace(ROW, (all, a, name, b, ver, c) => {
    if (!want.has(name)) return all;
    const v = want.get(name);
    return a + name + b + v + " ".repeat(Math.max(0, ver.length - v.length)) + c;
  });
  writeFileSync(registerPath, register);
  console.warn(`Updated ${drift.length} version(s) in docs/dependencies.md`);
} else if (drift.length) {
  console.warn(
    drift.map(([n, v]) => `note: ${n} is ${v}, register says ${listed.get(n)}`).join("\n") +
      "\nRun: node scripts/check-dependencies.mjs --fix",
  );
}
if (missing.length) {
  console.error(missing.join("\n"));
  process.exit(1);
}
console.warn(`Dependency register OK (${manifests.length} package files checked).`);
