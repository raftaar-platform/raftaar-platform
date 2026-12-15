/**
 * The parcel state machine exists twice: in TypeScript (apps, offline rider app) and
 * in Postgres (database trigger). This test fails if the two ever disagree.
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  allowedNextStates,
  DEFAULT_CASH_LIMITS,
  DEFAULT_DISPATCH_CONFIG,
  formatAwb,
  PARCEL_STATES,
  REQUIRED_RIDER_DOCS,
} from "../src/index.js";

const migrationsDir = join(dirname(fileURLToPath(import.meta.url)), "../../../supabase/migrations");

function readParcelMigration(): string {
  const file = readdirSync(migrationsDir).find((f) => f.endsWith("_parcels_core.sql"));
  if (!file) throw new Error("parcels_core migration not found");
  return readFileSync(join(migrationsDir, file), "utf8");
}

describe("TypeScript ↔ SQL parity", () => {
  const sql = readParcelMigration();

  it("has the same 15 states in the same order", () => {
    const enumBody = /create type public\.parcel_state as enum \(([\s\S]*?)\);/.exec(sql)?.[1];
    expect(enumBody).toBeDefined();
    const sqlStates = [...(enumBody ?? "").matchAll(/'([A-Z_]+)'/g)].map((m) => m[1]);
    expect(sqlStates).toEqual([...PARCEL_STATES]);
  });

  it("has exactly the same allowed transitions", () => {
    const block = /-- parity:transitions:start([\s\S]*?)-- parity:transitions:end/.exec(sql)?.[1];
    expect(block).toBeDefined();
    // Later migrations may add edges with a founder decision (e.g. T-138 DEST_HUB -> DELIVERED).
    const added = readdirSync(migrationsDir)
      .sort()
      .map((f) => readFileSync(join(migrationsDir, f), "utf8"))
      .flatMap((text) => [
        ...text.matchAll(
          /insert into public\.parcel_transitions \(from_state, to_state\) values \('([A-Z_]+)', '([A-Z_]+)'\)/g,
        ),
      ])
      .map((m) => `${m[1]}->${m[2]}`);
    const sqlEdges = [
      ...new Set([
        ...[...(block ?? "").matchAll(/\('([A-Z_]+)', '([A-Z_]+)'\)/g)].map(
          (m) => `${m[1]}->${m[2]}`,
        ),
        ...added,
      ]),
    ].sort();
    const tsEdges = PARCEL_STATES.flatMap((from) =>
      allowedNextStates(from).map((to) => `${from}->${to}`),
    ).sort();
    expect(sqlEdges).toEqual(tsEdges);
  });

  it("documents the AWB vector the SQL test asserts", () => {
    // supabase/tests/core_schema.test.sql asserts private.format_awb('PK', 1) = this value
    expect(formatAwb("PK", 1)).toBe("REPK0000000018");
    expect(readFileSync(join(migrationsDir, "../tests/core_schema.test.sql"), "utf8")).toContain(
      "'REPK0000000018'",
    );
  });

  it("uses the same dispatch defaults as dispatch_settings", () => {
    const file = readdirSync(migrationsDir).find((f) => f.endsWith("_pickup_jobs.sql"));
    const pj = readFileSync(join(migrationsDir, file ?? ""), "utf8");
    const def = (col: string) =>
      Number(new RegExp(`${col}\\s+int\\s+not null default (\\d+)`).exec(pj)?.[1]);
    expect(def("offer_floor_bps")).toBe(DEFAULT_DISPATCH_CONFIG.offerFloorBps);
    expect(def("offer_cap_bps")).toBe(DEFAULT_DISPATCH_CONFIG.offerCapBps);
    expect(def("round_seconds")).toBe(DEFAULT_DISPATCH_CONFIG.roundSeconds);
    expect(def("nearest_first_rounds")).toBe(DEFAULT_DISPATCH_CONFIG.nearestFirstRounds);
    expect(def("max_open_jobs")).toBe(DEFAULT_DISPATCH_CONFIG.maxOpenJobs);
  });

  it("uses the same rider cash limits as money_settings (BR-02)", () => {
    const file = readdirSync(migrationsDir).find((f) => f.endsWith("_money_core.sql"));
    const mc = readFileSync(join(migrationsDir, file ?? ""), "utf8");
    const m = /values \('PK', (\d+), (\d+)\);/.exec(mc);
    expect(Number(m?.[1])).toBe(DEFAULT_CASH_LIMITS.PKR?.warnAt.amountMinor);
    expect(Number(m?.[2])).toBe(DEFAULT_CASH_LIMITS.PKR?.lockAt.amountMinor);
  });

  it("requires the same rider documents per vehicle as the database (T-073)", () => {
    const file = readdirSync(migrationsDir).find((f) => f.endsWith("_rider_documents.sql"));
    const sql = readFileSync(join(migrationsDir, file ?? ""), "utf8");
    for (const [vehicle, kinds] of Object.entries(REQUIRED_RIDER_DOCS)) {
      const m = new RegExp(`when '${vehicle}'\\s+then array\\[([^\\]]+)\\]`).exec(sql);
      const fromSql = (m?.[1] ?? "").split(",").map((s) => s.trim().replace(/'/g, ""));
      expect(fromSql, vehicle).toEqual([...kinds]);
    }
  });
});

describe("freelance levels: TypeScript ↔ SQL parity (ADR 0019)", () => {
  it("seeds the same levels as FREELANCE_LEVELS", async () => {
    const { FREELANCE_LEVELS } = await import("../src/freelance-limits.js");
    const file = readdirSync(migrationsDir).find((f) =>
      f.endsWith("_security_deposits_rider_limits.sql"),
    );
    if (!file) throw new Error("security_deposits_rider_limits migration not found");
    const sql = readFileSync(join(migrationsDir, file), "utf8");
    const block =
      /-- parity:freelance-levels:start([\s\S]*?)-- parity:freelance-levels:end/.exec(sql)?.[1] ??
      "";
    const rows = [...block.matchAll(/\((\d+), (\d+), (\d+), (\d+|null)\)/g)].map((m) => ({
      level: Number(m[1]),
      minCodDeliveries: Number(m[2]),
      cashLimitMinor: Number(m[3]),
      parcelCap: m[4] === "null" ? null : Number(m[4]),
    }));
    expect(rows).toEqual(
      FREELANCE_LEVELS.map((l) => ({
        level: l.level,
        minCodDeliveries: l.minCodDeliveries,
        cashLimitMinor: l.cashLimit.amountMinor,
        parcelCap: l.parcelCap,
      })),
    );
  });
});
