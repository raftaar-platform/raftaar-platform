"use server";

import { type BookingError } from "../../../../lib/booking/booking";
import {
  batchKeyFor,
  type BulkRowInput,
  bulkRowError,
  checkCsv,
  type CheckResult,
  MAX_ROWS,
} from "../../../../lib/booking/bulk-booking";
import { supabaseServer } from "../../../../lib/supabase/server";

/** Checks an uploaded CSV against the seller's cities and COD limit; books nothing. */
export async function previewBulk(csv: string): Promise<CheckResult> {
  if (csv.length > 400_000) return { ok: false, error: "too_many" };
  const supabase = await supabaseServer();
  const [{ data: ctx }, { data: cities }] = await Promise.all([
    supabase.rpc("my_booking_context"),
    supabase.from("cities").select("id, name").eq("country_code", "PK"),
  ]);
  const limit = Number((ctx as { cod_limit_minor?: number } | null)?.cod_limit_minor ?? 0);
  return checkCsv(csv, (cities ?? []) as { id: string; name: string }[], limit);
}

export interface BulkRowResult {
  readonly index: number;
  readonly ok: boolean;
  readonly awb?: string;
  readonly error?: BookingError;
}

export type BulkBookResult =
  | {
      readonly ok: true;
      readonly booked: number;
      readonly failed: number;
      readonly rows: readonly BulkRowResult[];
    }
  | { readonly ok: false; readonly error: "failed" | "too_many" };

const isRow = (r: unknown): r is BulkRowInput => {
  const o = r as Record<string, unknown>;
  return (
    typeof o?.name === "string" &&
    typeof o.phone === "string" &&
    typeof o.address === "string" &&
    typeof o.city === "string" &&
    Number.isInteger(o.weight_g) &&
    Number.isInteger(o.cod_minor) &&
    Number.isInteger(o.declared_minor)
  );
};

/** Books the checked rows. Same rows again = same batch key = no double booking. */
export async function bookBulk(rows: readonly BulkRowInput[]): Promise<BulkBookResult> {
  if (!Array.isArray(rows) || rows.length === 0 || !rows.every(isRow))
    return { ok: false, error: "failed" };
  if (rows.length > MAX_ROWS) return { ok: false, error: "too_many" };
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("book_parcels_bulk", {
    p_batch_key: await batchKeyFor(rows),
    p_rows: rows,
  });
  if (error) return { ok: false, error: "failed" };
  const d = data as {
    booked: number;
    failed: number;
    rows: { row: number; ok: boolean; awb?: string; error?: string }[];
  };
  return {
    ok: true,
    booked: d.booked,
    failed: d.failed,
    rows: d.rows.map((r) => ({
      index: r.row - 1,
      ok: r.ok,
      ...(r.awb ? { awb: r.awb } : {}),
      ...(r.ok ? {} : { error: bulkRowError(r.error ?? "") }),
    })),
  };
}
