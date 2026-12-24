/**
 * Bulk booking from a CSV file (T-055, FL-05). Pure: reads text, checks every row and builds
 * what the database needs. The database checks every row again when booking.
 */
import { pkMobile } from "@raftaar/schemas";
import { type BookingError, bookingErrorFrom, kgToGrams, rupeesToMinor } from "./booking";

export const MAX_ROWS = 200;

/** Splits CSV text into rows of cells. Handles quotes, commas and line breaks inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

export type Field = "name" | "phone" | "address" | "city" | "weight" | "cod" | "declared" | "email";

/** Header words people use, matched without case, spaces or punctuation. */
const ALIASES: Readonly<Record<Field, readonly string[]>> = {
  name: ["name", "buyername", "receiver", "receivername", "customer", "customername"],
  phone: ["phone", "mobile", "buyerphone", "receiverphone", "contact", "phonenumber"],
  address: ["address", "deliveryaddress", "buyeraddress"],
  city: ["city", "destination", "destinationcity"],
  weight: ["weight", "weightkg", "kg"],
  cod: ["cod", "codrs", "cashtocollect", "codamount", "amount"],
  declared: ["declared", "declaredrs", "value", "declaredvalue", "goodsvalue"],
  email: ["email", "buyeremail"],
};
const REQUIRED: readonly Field[] = ["name", "phone", "address", "city", "weight"];

const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");

/** Which column holds which field; missing required fields are listed. */
export function mapHeader(header: readonly string[]): {
  readonly columns: Partial<Record<Field, number>>;
  readonly missing: readonly Field[];
} {
  const columns: Partial<Record<Field, number>> = {};
  header.forEach((h, i) => {
    const key = norm(h);
    for (const f of Object.keys(ALIASES) as Field[]) {
      if (columns[f] === undefined && ALIASES[f].includes(key)) columns[f] = i;
    }
  });
  return { columns, missing: REQUIRED.filter((f) => columns[f] === undefined) };
}

export interface BulkRowInput {
  readonly name: string;
  readonly phone: string;
  readonly address: string;
  readonly city: string;
  readonly weight_g: number;
  readonly cod_minor: number;
  readonly declared_minor: number;
  readonly email?: string;
}

export interface CheckedRow {
  /** Line number in the file (header = 1), so the seller can find it. */
  readonly line: number;
  readonly name: string;
  readonly cityName: string;
  readonly codMinor: number;
  readonly errors: readonly BookingError[];
  /** Ready for the database when there are no errors. */
  readonly payload: BulkRowInput | null;
}

export type CheckResult =
  | {
      readonly ok: false;
      readonly error: "empty" | "header" | "too_many";
      readonly missing?: readonly Field[];
    }
  | { readonly ok: true; readonly rows: readonly CheckedRow[] };

/** Checks a whole file. Cities are matched by name without case. */
export function checkCsv(
  text: string,
  cities: readonly { readonly id: string; readonly name: string }[],
  codLimitMinor: number,
): CheckResult {
  const all = parseCsv(text);
  const [header, ...body] = all;
  if (!header || body.length === 0) return { ok: false, error: "empty" };
  const { columns, missing } = mapHeader(header);
  if (missing.length) return { ok: false, error: "header", missing };
  if (body.length > MAX_ROWS) return { ok: false, error: "too_many" };
  const cityByName = new Map(cities.map((c) => [c.name.trim().toLowerCase(), c]));
  const cell = (r: readonly string[], f: Field) => {
    const i = columns[f];
    return i === undefined ? "" : (r[i] ?? "").trim();
  };

  return {
    ok: true,
    rows: body.map((r, idx) => {
      const errors: BookingError[] = [];
      const name = cell(r, "name");
      const address = cell(r, "address");
      const cityName = cell(r, "city");
      const phone = pkMobile.safeParse(cell(r, "phone"));
      const grams = kgToGrams(cell(r, "weight"));
      const cod = rupeesToMinor(cell(r, "cod"));
      const declared = rupeesToMinor(cell(r, "declared"));
      const city = cityByName.get(cityName.toLowerCase());
      if (name.length < 2 || name.length > 120) errors.push("name");
      if (!phone.success) errors.push("phone");
      if (address.length < 5 || address.length > 500) errors.push("address");
      if (!city) errors.push("city");
      if (grams === null) errors.push("weight");
      if (cod === null || declared === null) errors.push("amount");
      else if (cod > codLimitMinor) errors.push("cod_limit");
      const email = cell(r, "email");
      return {
        line: idx + 2,
        name,
        cityName,
        codMinor: cod ?? 0,
        errors,
        payload:
          errors.length === 0 && phone.success && city && grams !== null
            ? {
                name,
                phone: phone.data,
                address,
                city: city.id,
                weight_g: grams,
                cod_minor: cod ?? 0,
                declared_minor: declared ?? 0,
                ...(email ? { email } : {}),
              }
            : null,
      };
    }),
  };
}

/** A database row result turned into the form's message key. */
export const bulkRowError = (message: string): BookingError => bookingErrorFrom(message);

/** Same file, same key: uploading it again returns the same parcels (no double booking). */
export async function batchKeyFor(rows: readonly BulkRowInput[]): Promise<string> {
  const data = new TextEncoder().encode(JSON.stringify(rows));
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  return "bk-" + Array.from(digest.slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** The template sellers download: obviously fake sample rows. */
export const TEMPLATE_CSV =
  "name,phone,address,city,weight_kg,cod_rs,declared_rs,email\n" +
  'Ahmed,03001234567,"House 1, Street 2, Saddar",Rawalpindi,0.8,3500,,\n' +
  'Sana,03111234567,"Flat 3, Blue Area",Islamabad,0.4,,,\n';
