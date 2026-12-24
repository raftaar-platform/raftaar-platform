import { describe, expect, it } from "vitest";
import {
  batchKeyFor,
  checkCsv,
  mapHeader,
  MAX_ROWS,
  parseCsv,
  TEMPLATE_CSV,
} from "../lib/booking/bulk-booking";

const CITIES = [
  { id: "00000000-0000-4000-8000-000000000001", name: "Islamabad" },
  { id: "00000000-0000-4000-8000-000000000002", name: "Rawalpindi" },
];

describe("parseCsv", () => {
  it("handles quotes, commas, escaped quotes, CRLF and a BOM", () => {
    const rows = parseCsv('\uFEFFname,address\r\n"Ali","House 1, ""Green"" Street"\r\n\r\n');
    expect(rows).toEqual([
      ["name", "address"],
      ["Ali", 'House 1, "Green" Street'],
    ]);
  });
});

describe("mapHeader", () => {
  it("accepts common header words and lists what is missing", () => {
    expect(
      mapHeader(["Buyer Name", "Mobile", "Delivery Address", "City", "Weight (kg)"]).missing,
    ).toEqual([]);
    expect(mapHeader(["name", "phone"]).missing).toEqual(["address", "city", "weight"]);
  });
});

describe("checkCsv", () => {
  it("passes the template rows and builds database payloads", () => {
    const r = checkCsv(TEMPLATE_CSV, CITIES, 1_000_000);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.rows).toHaveLength(2);
    expect(r.rows.every((x) => x.errors.length === 0)).toBe(true);
    expect(r.rows[0]?.payload).toMatchObject({
      phone: "+923001234567",
      city: CITIES[1]?.id,
      weight_g: 800,
      cod_minor: 350_000,
    });
  });

  it("reports each problem on its own line number", () => {
    const csv =
      "name,phone,address,city,weight_kg,cod_rs\n" +
      "A,12345,x,Karachi,abc,12.5\n" +
      "Bilal,03001234567,House 5 Main Road,islamabad,1,20000\n";
    const r = checkCsv(csv, CITIES, 1_000_000);
    if (!r.ok) throw new Error("expected rows");
    expect(r.rows[0]?.line).toBe(2);
    expect(r.rows[0]?.errors).toEqual(["name", "phone", "address", "city", "weight", "amount"]);
    expect(r.rows[1]?.errors).toEqual(["cod_limit"]);
    expect(r.rows[1]?.payload).toBeNull();
  });

  it("refuses empty files, missing headers and too many rows", () => {
    expect(checkCsv("", CITIES, 1)).toEqual({ ok: false, error: "empty" });
    expect(checkCsv("name,phone\nA,B\n", CITIES, 1)).toMatchObject({ ok: false, error: "header" });
    const big = "name,phone,address,city,weight\n" + "a,b,c,d,1\n".repeat(MAX_ROWS + 1);
    expect(checkCsv(big, CITIES, 1)).toEqual({ ok: false, error: "too_many" });
  });
});

describe("batchKeyFor", () => {
  it("gives the same key for the same rows, a new key for different rows", async () => {
    const r = checkCsv(TEMPLATE_CSV, CITIES, 1_000_000);
    if (!r.ok) throw new Error("expected rows");
    const p = r.rows.flatMap((x) => (x.payload ? [x.payload] : []));
    const k1 = await batchKeyFor(p);
    expect(k1).toMatch(/^bk-[0-9a-f]{32}$/);
    expect(await batchKeyFor(p)).toBe(k1);
    expect(await batchKeyFor(p.slice(1))).not.toBe(k1);
  });
});
