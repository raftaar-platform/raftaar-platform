/**
 * T-168: every internal page must check who is signed in, so typing /admin, /hub, /rider and
 * so on never shows an internal screen to the public. A page passes when it, or a layout above
 * it, calls one of the guards below. New internal pages without a guard fail CI.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const APP = join(__dirname, "..", "app");
const PROTECTED = ["admin", "hub", "cash", "counter", "rider", "seller", "design", "staff"];
const GUARDS = ["requireVerifiedStaff(", "requireStaffDevice(", "auth.getUser()"];
// Shared page openers that sign in, check the device and 404 on their own.
const SELF_GUARDING = ["openHubPage("];

function pages(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return pages(p);
    return name === "page.tsx" ? [p] : [];
  });
}

function guarded(page: string): boolean {
  const own = readFileSync(page, "utf8");
  if (SELF_GUARDING.some((g) => own.includes(g))) return true;
  const ownOk =
    GUARDS.some((g) => own.includes(g)) &&
    (own.includes("redirect(") || own.includes("notFound(") || own.includes("require"));
  if (ownOk) return true;
  // a layout.tsx in the same folder or any parent folder up to app/ counts too
  for (let d = dirname(page); d.startsWith(APP); d = dirname(d)) {
    try {
      const layout = readFileSync(join(d, "layout.tsx"), "utf8");
      if (GUARDS.some((g) => layout.includes(g))) return true;
    } catch {
      // no layout here
    }
    if (d === APP) break;
  }
  return false;
}

/** Pages that are meant to open without signing in (staff 2FA and device steps). */
const PUBLIC_OK = new Set(["staff/device/blocked/page.tsx"]);

describe("internal pages check the signed-in person", () => {
  for (const root of PROTECTED) {
    let list: string[] = [];
    try {
      list = pages(join(APP, root));
    } catch {
      list = [];
    }
    for (const page of list) {
      const rel = relative(APP, page);
      if (PUBLIC_OK.has(rel)) continue;
      it(rel, () => {
        expect(guarded(page)).toBe(true);
      });
    }
  }
});
