import { describe, expect, it } from "vitest";
import {
  buildProps,
  headlineFrom,
  highlightsFrom,
  MUSIC_STARTS_SECONDS,
  musicStartFor,
  sanitize,
} from "../src/props.js";

describe("public copy is safe", () => {
  it("drops lines that mention secrets, schema or security internals", () => {
    expect(sanitize("- Rotate the service_role key in Vault", 64)).toBeNull();
    expect(sanitize("- New RLS policy on parcels", 64)).toBeNull();
    expect(sanitize("- Supabase migration for ledger", 64)).toBeNull();
    expect(sanitize("- Fixed a vulnerability in login", 64)).toBeNull();
  });

  it("removes code, paths and links but keeps the meaning", () => {
    expect(
      sanitize("- Riders deposit cash with `record_cash_deposit()` in supabase/x.sql", 80),
    ).toBe("Riders deposit cash with in");
    expect(sanitize("- See [docs](https://example.com) for payouts", 64)).toBe("See for payouts");
  });

  it("shortens long lines on a word boundary", () => {
    const s = sanitize("- " + "delivery ".repeat(20), 30);
    expect(s?.length).toBeLessThanOrEqual(30);
    expect(s?.endsWith("…")).toBe(true);
  });
});

describe("headline and highlights", () => {
  it("strips the commit prefix and task id", () => {
    expect(headlineFrom("feat(db): T-022 money core — double-entry ledger")).toBe(
      "money core — double-entry ledger",
    );
  });

  it("falls back when the title is unsafe", () => {
    expect(headlineFrom("fix: rotate leaked api key")).toBe("New progress on the Raftaar platform");
  });

  it("takes at most 4 safe bullets and skips code blocks", () => {
    const body = [
      "## What changed",
      "- internal technical note that must not appear",
      "## Public update",
      "- Cash on delivery recorded on delivery",
      "```sql",
      "- select * from secrets",
      "```",
      "- New RLS policy",
      "- Riders deposit cash at the hub",
      "- Payouts need two approvals",
      "- Slip and bank reference shown to seller",
      "- Fifth line that should not appear",
    ].join("\n");
    expect(highlightsFrom(body)).toEqual([
      "Cash on delivery recorded on delivery",
      "Riders deposit cash at the hub",
      "Payouts need two approvals",
      "Slip and bank reference shown to seller",
    ]);
  });

  it("uses nothing when the PR has no public section", () => {
    expect(highlightsFrom("- technical bullet one\n- technical bullet two")).toEqual([]);
  });

  it("builds full props", () => {
    const p = buildProps(
      {
        number: 13,
        title: "feat(db): T-022 money core",
        body: "- Payouts need two approvals",
        mergedAt: "2026-11-29T16:00:00Z",
      },
      120,
      7,
    );
    expect(p).toMatchObject({
      updateNumber: 7,
      taskId: "T-022",
      testsPassed: 120,
      dateLabel: "29 Nov 2026",
    });
  });
});

describe("music", () => {
  it("rotates through the track sections so consecutive videos differ", () => {
    const starts = [1, 2, 3, 4, 5, 6].map(musicStartFor);
    expect(new Set(starts).size).toBe(MUSIC_STARTS_SECONDS.length);
    expect(musicStartFor(7)).toBe(musicStartFor(1));
  });

  it("keeps every cut inside the 173 s track", () => {
    for (const s of MUSIC_STARTS_SECONDS) expect(s + 16.5).toBeLessThan(167);
  });
});
