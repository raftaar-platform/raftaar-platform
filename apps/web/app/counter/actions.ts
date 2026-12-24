"use server";

import { pkMobile } from "@raftaar/schemas";
import { redirect } from "next/navigation";
import { checkAwb } from "../../lib/shared/awb-input";
import { kgToGrams, rupeesToMinor } from "../../lib/booking/booking";
import {
  cleanWalletRef,
  type CounterError,
  counterErrorFrom,
  isWalletProvider,
} from "../../lib/counter/counter-booking";
import {
  type DropoffReceiptRef,
  type DropoffRow,
  parseDropoffResult,
} from "../../lib/counter/counter-dropoff";
import { type FeeError, feeErrorFrom } from "../../lib/public/customer-fee";
import { supabaseServer } from "../../lib/supabase/server";
import { UUID } from "../../lib/shared/format";

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export interface CounterState {
  readonly error: CounterError | null;
}

/** Walk-in booking + payment (T-060). Prepaid only; the database checks staff, price and money. */
export async function counterBook(_prev: CounterState, form: FormData): Promise<CounterState> {
  const lang = form.get("lang") === "en" ? "en" : "ur";
  const node = String(form.get("node") ?? "");
  const key = String(form.get("key") ?? "");
  const senderName = String(form.get("sender_name") ?? "").trim();
  const senderPhone = pkMobile.safeParse(String(form.get("sender_phone") ?? ""));
  const name = String(form.get("name") ?? "").trim();
  const phone = pkMobile.safeParse(String(form.get("phone") ?? ""));
  const email = String(form.get("email") ?? "").trim();
  const address = String(form.get("address") ?? "").trim();
  const city = String(form.get("city") ?? "");
  const grams = kgToGrams(form.get("weight"));
  const declared = rupeesToMinor(form.get("declared"));
  const method = form.get("method") === "wallet" ? "wallet" : "cash";
  const provider = form.get("provider");
  const ref = cleanWalletRef(form.get("ref"));

  if (!UUID.test(node)) return { error: "not_staff" };
  if (senderName.length < 2 || senderName.length > 120 || !senderPhone.success)
    return { error: "sender" };
  if (name.length < 2 || name.length > 120) return { error: "receiver" };
  if (!phone.success) return { error: "phone" };
  if (email && !EMAIL.test(email)) return { error: "receiver" };
  if (address.length < 5 || address.length > 500) return { error: "address" };
  if (!UUID.test(city)) return { error: "city" };
  if (grams === null) return { error: "weight" };
  if (declared === null) return { error: "amount" };
  if (method === "wallet" && (!isWalletProvider(provider) || !ref)) return { error: "wallet" };

  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("counter_book", {
    p_node: node,
    p_sender_name: senderName,
    p_sender_phone: senderPhone.data,
    p_receiver_name: name,
    p_receiver_phone: phone.data,
    p_receiver_address: address,
    p_receiver_city: city,
    p_weight_g: grams,
    p_declared_minor: declared,
    p_method: method,
    p_booking_key: key,
    p_receiver_email: email || null,
    p_wallet_provider: method === "wallet" ? provider : null,
    p_wallet_ref: method === "wallet" ? ref : null,
  });
  if (error) return { error: counterErrorFrom(error.message, error.code) };
  const awb = (data as { awb: string }).awb;
  redirect(`/counter/receipt/${awb}?lang=${lang}`);
}

export type DropoffActionResult =
  | { readonly ok: true; readonly rows: DropoffRow[]; readonly receipts: DropoffReceiptRef[] }
  | { readonly ok: false };

/** Seller drop-off (T-061): the database checks the outlet and each parcel's state. */
export async function counterDropoff(node: string, awbs: string[]): Promise<DropoffActionResult> {
  if (!UUID.test(node) || awbs.length === 0 || awbs.length > 200) return { ok: false };
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("counter_dropoff", { p_node: node, p_awbs: awbs });
  if (error) return { ok: false };
  return { ok: true, ...parseDropoffResult(data) };
}

export interface FeeState {
  readonly error: FeeError | null;
}

/** Home-pickup fee (T-122, ADR 0014): the database checks staff, parcel, amount and money. */
export async function collectCustomerFee(_prev: FeeState, form: FormData): Promise<FeeState> {
  const lang = form.get("lang") === "en" ? "en" : "ur";
  const node = String(form.get("node") ?? "");
  const awb = checkAwb(String(form.get("awb") ?? ""));
  const method = form.get("method") === "wallet" ? "wallet" : "cash";
  const provider = form.get("provider");
  const ref = cleanWalletRef(form.get("ref"));
  if (!UUID.test(node)) return { error: "not_staff" };
  if (!awb.ok) return { error: "awb" };
  if (method === "wallet" && (!isWalletProvider(provider) || !ref)) return { error: "wallet" };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("collect_customer_fee", {
    p_node: node,
    p_awb: awb.awb,
    p_method: method,
    p_wallet_provider: method === "wallet" ? provider : null,
    p_wallet_ref: method === "wallet" ? ref : null,
  });
  if (error) return { error: feeErrorFrom(error.message, error.code) };
  redirect(`/counter/receipt/${awb.awb}?lang=${lang}`);
}
