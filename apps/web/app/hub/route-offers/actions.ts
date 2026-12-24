"use server";

import { revalidatePath } from "next/cache";
import { offerDateOk, offerKgOk, parseBagIds } from "@raftaar/domain";
import { type OfferError, offerErrorFrom } from "../../../lib/carrier/route-offers";
import { UUID } from "../../../lib/shared/format";
import { supabaseServer } from "../../../lib/supabase/server";

export type OfferResult =
  | {
      readonly ok: true;
      readonly missing?: readonly string[];
      readonly extra?: readonly string[];
      readonly problem?: boolean;
    }
  | { readonly ok: false; readonly error: OfferError };

const fail = (error: OfferError): OfferResult => ({ ok: false, error });
const pkToday = (): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date());

function bags(text: string): { ids: string[] } | { error: OfferError } {
  const r = parseBagIds(typeof text === "string" ? text.slice(0, 2000) : "");
  if (r.error === "none") return { error: "bags_none" };
  if (r.error === "too_many") return { error: "bags_too_many" };
  if (r.error === "bad_id") return { error: "bags_bad" };
  if (r.error === "duplicate") return { error: "bags_duplicate" };
  return { ids: r.ids };
}

export async function postOffer(
  origin: string,
  destination: string,
  date: string,
  kg: string,
  bagText: string,
): Promise<OfferResult> {
  if (!UUID.test(origin) || !UUID.test(destination) || origin === destination)
    return fail("destination");
  if (!offerDateOk(date, pkToday())) return fail("date");
  const weight = Number(kg);
  if (!offerKgOk(weight)) return fail("weight");
  const b = bags(bagText);
  if ("error" in b) return fail(b.error);
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("create_route_offer", {
    p_origin: origin,
    p_destination: destination,
    p_date: date,
    p_max_kg: weight,
    p_bags: b.ids,
  });
  if (error) return fail(offerErrorFrom(error.message));
  revalidatePath("/hub/route-offers");
  return { ok: true };
}

export async function handOver(offer: string, bagText: string): Promise<OfferResult> {
  if (!UUID.test(offer)) return fail("failed");
  const b = bags(bagText);
  if ("error" in b) return fail(b.error);
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("record_route_offer_handover", {
    p_offer: offer,
    p_bags: b.ids,
  });
  if (error) return fail(offerErrorFrom(error.message));
  const r = data as { ok: boolean; missing: string[]; extra: string[] };
  revalidatePath("/hub/route-offers");
  return { ok: true, problem: !r.ok, missing: r.missing, extra: r.extra };
}

export async function receive(offer: string, bagText: string): Promise<OfferResult> {
  if (!UUID.test(offer)) return fail("failed");
  const r0 = parseBagIds(typeof bagText === "string" ? bagText.slice(0, 2000) : "");
  if (r0.error === "bad_id" || r0.error === "too_many") return fail("bags_bad");
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("record_route_offer_receipt", {
    p_offer: offer,
    p_bags: r0.ids,
  });
  if (error) return fail(offerErrorFrom(error.message));
  const r = data as { ok: boolean; missing: string[]; extra: string[] };
  revalidatePath("/hub/route-offers");
  return { ok: true, problem: !r.ok, missing: r.missing, extra: r.extra };
}

export async function cancelOffer(offer: string): Promise<OfferResult> {
  if (!UUID.test(offer)) return fail("failed");
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("cancel_route_offer", { p_offer: offer });
  if (error) return fail(offerErrorFrom(error.message));
  revalidatePath("/hub/route-offers");
  return { ok: true };
}
