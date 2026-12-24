"use server";

import { revalidatePath } from "next/cache";
import { awbFromScan } from "../../../lib/shared/camera-scan";
import { type CountError, countError } from "../../../lib/hub/stock-count";
import { supabaseServer } from "../../../lib/supabase/server";
import { UUID } from "../../../lib/shared/format";

export type CountResult =
  | {
      readonly ok: true;
      readonly id?: string;
      readonly scanned?: number;
      readonly result?: unknown;
    }
  | { readonly ok: false; readonly error: CountError };

export async function startCount(node: string): Promise<CountResult> {
  if (!UUID.test(node)) return { ok: false, error: "failed" };
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("start_stock_count", { p_node: node });
  if (error) return { ok: false, error: countError(error.message) };
  return typeof data === "string" ? { ok: true, id: data } : { ok: false, error: "failed" };
}

export async function scanStock(count: string, awb: string): Promise<CountResult> {
  const a = awbFromScan(typeof awb === "string" ? awb : "");
  if (!UUID.test(count)) return { ok: false, error: "failed" };
  if (!a) return { ok: false, error: "awb" };
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("scan_stock", { p_count: count, p_awb: a });
  if (error) return { ok: false, error: countError(error.message) };
  return { ok: true, scanned: typeof data === "number" ? data : 0 };
}

export async function closeCount(count: string, note: string): Promise<CountResult> {
  if (!UUID.test(count)) return { ok: false, error: "failed" };
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("close_stock_count", {
    p_count: count,
    p_note: typeof note === "string" ? note.trim().slice(0, 1000) : "",
  });
  if (error) return { ok: false, error: countError(error.message) };
  revalidatePath("/hub/count");
  return { ok: true, result: data };
}
