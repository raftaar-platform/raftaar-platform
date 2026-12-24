/** Hub sort helpers (T-135): parse zones and rider room from the database. Rules live in domain. */
import { type RiderRoom, riderRoom, type ZoneRule } from "@raftaar/domain";

export interface Zone extends ZoneRule {
  readonly name: string;
  readonly usualRider: string | null;
}

export function parseZones(v: unknown): Zone[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((z): z is Record<string, unknown> => Boolean(z) && typeof z === "object")
    .map((z) => ({
      id: String(z.id ?? ""),
      name: String(z.name ?? ""),
      keywords: Array.isArray(z.keywords)
        ? z.keywords.filter((k): k is string => typeof k === "string")
        : [],
      usualRider: typeof z.usual_rider_id === "string" ? z.usual_rider_id : null,
    }))
    .filter((z) => z.id && z.name);
}

const num = (v: unknown): number | null =>
  v === null || v === undefined || v === "" ? null : Number(v);

export function parseRooms(v: unknown): Record<string, RiderRoom> {
  const out: Record<string, RiderRoom> = {};
  if (!Array.isArray(v)) return out;
  for (const r of v) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const id = String(o.id ?? "");
    if (!id) continue;
    out[id] = riderRoom({
      cashStatus: typeof o.cash_status === "string" ? o.cash_status : null,
      limitMinor: num(o.limit_minor),
      exposureMinor: Number(o.exposure_minor) || 0,
      parcelCap: num(o.parcel_cap),
      parcelsOut: Number(o.parcels_out) || 0,
    });
  }
  return out;
}

/** Keywords typed as "F-7, Jinnah Super; Blue Area" -> clean list. */
export function keywordList(text: string): string[] {
  return [
    ...new Set(
      text
        .split(/[,;\n]/)
        .map((k) => k.trim())
        .filter((k) => k.length >= 2 && k.length <= 40),
    ),
  ].slice(0, 30);
}
