/* eslint-env node */
/* global URL, console, process */
// T-015: every dependency named in a package.json must have a row in docs/dependencies.md.
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const register = readFileSync(join(root, "docs/dependencies.md"), "utf8");
const listed = new Set(
  [...register.matchAll(/^\|\s*(\S+)\s*\|\s*(\S+)\s*\|/gm)].map((m) => `${m[1]}@${m[2]}`),
);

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
      else if (!listed.has(`${name}@${version}`))
        missing.push(`${m}: ${name}@${version} has no row in docs/dependencies.md`);
    }
  }
}
if (missing.length) {
  console.error(missing.join("\n"));
  process.exit(1);
}
console.warn(`Dependency register OK (${manifests.length} package files checked).`);
