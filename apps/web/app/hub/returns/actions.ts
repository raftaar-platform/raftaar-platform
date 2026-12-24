"use server";

import { revalidatePath } from "next/cache";
import { RTO_REASONS } from "@raftaar/domain";
import { awbFromScan } from "../../../lib/shared/camera-scan";
import { type ReturnError, returnError } from "../../../lib/hub/returns";
import { supabaseServer } from "../../../lib/supabase/server";
import { UUID } from "../../../lib/shared/format";

export type ReturnResult =
  | { readonly ok: true; readonly code?: string; readonly count?: number }
  | { readonly ok: false; readonly error: ReturnError };
const fail = (error: ReturnError): ReturnResult => ({ ok: false, error });

export async function startReturn(
  node: string,
  awb: string,
  reason: string,
): Promise<ReturnResult> {
  if (!UUID.test(node)) return fail("failed");
  if (!(RTO_REASONS as readonly string[]).includes(reason)) return fail("reason");
  const a = awbFromScan(typeof awb === "string" ? awb : "");
  if (!a) return fail("awb");
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("start_return", {
    p_node: node,
    p_awb: a,
    p_reason: reason,
  });
  if (error) return fail(returnError(error.message));
  revalidatePath("/hub/returns");
  return { ok: true };
}

export async function makeBatch(node: string, seller: string): Promise<ReturnResult> {
  if (!UUID.test(node) || !UUID.test(seller)) return fail("failed");
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("batch_returns", { p_node: node, p_seller: seller });
  if (error) return fail(returnError(error.message));
  revalidatePath("/hub/returns");
  return typeof data === "string" ? { ok: true, code: data } : { ok: true };
}

export async function handOver(batch: string, name: string): Promise<ReturnResult> {
  const who = typeof name === "string" ? name.trim().slice(0, 80) : "";
  if (!UUID.test(batch)) return fail("failed");
  if (who.length < 2) return fail("name");
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("hand_over_return_batch", {
    p_batch: batch,
    p_received_by: who,
  });
  if (error) return fail(returnError(error.message));
  revalidatePath("/hub/returns");
  return { ok: true, count: typeof data === "number" ? data : 0 };
}
