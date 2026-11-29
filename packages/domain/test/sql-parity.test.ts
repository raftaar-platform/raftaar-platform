/**
 * The parcel state machine exists twice: in TypeScript (apps, offline rider app) and
 * in Postgres (database trigger). This test fails if the two ever disagree.
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { allowedNextStates, formatAwb, PARCEL_STATES } from "../src/index.js";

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
    const sqlEdges = [...(block ?? "").matchAll(/\('([A-Z_]+)', '([A-Z_]+)'\)/g)]
      .map((m) => `${m[1]}->${m[2]}`)
      .sort();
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
});
