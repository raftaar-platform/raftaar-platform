"use server";

import { pkMobile } from "@raftaar/schemas";
import { redirect } from "next/navigation";
import { kgToGrams } from "../../lib/booking/booking";
import { isSlot, type SendError, sendErrorFrom } from "../../lib/public/customer-pickup";
import type { QuoteView } from "../../lib/booking/booking";
import { quoteView } from "../../lib/booking/booking";
import { supabaseServer } from "../../lib/supabase/server";
import { UUID } from "../../lib/shared/format";

const KEY = /^[A-Za-z0-9-]{8,64}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export interface SendState {
  readonly error: SendError | null;
}

/** Price shown before booking: the signed-in customer's walk-in price, no COD. */
export async function previewHomePickup(input: {
  readonly from: string;
  readonly to: string;
  readonly weightKg: string;
}): Promise<QuoteView | null> {
  const grams = kgToGrams(input.weightKg);
  if (!UUID.test(input.from) || !UUID.test(input.to) || grams === null || grams > 30000)
    return null;
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("quote_price", {
    p_service: input.from === input.to ? "intra_city" : "inter_city",
    p_origin_city: input.from,
    p_destination_city: input.to,
    p_weight_g: grams,
    p_cod_minor: 0,
    p_declared_minor: 0,
  });
  return error ? null : quoteView(data);
}

/** Books the home pickup (T-122). The database checks everything again. */
export async function bookHomePickup(_prev: SendState, form: FormData): Promise<SendState> {
  const lang = form.get("lang") === "en" ? "en" : "ur";
  const s = (k: string) => String(form.get(k) ?? "").trim();
  const senderPhone = pkMobile.safeParse(s("sender_phone"));
  const receiverPhone = pkMobile.safeParse(s("receiver_phone"));
  const grams = kgToGrams(form.get("weight"));
  const slot = form.get("slot");
  const email = s("receiver_email");

  if (s("sender_name").length < 2 || !senderPhone.success) return { error: "sender" };
  if (s("pickup_address").length < 10) return { error: "pickup_address" };
  if (s("receiver_name").length < 2 || !receiverPhone.success || s("receiver_address").length < 10)
    return { error: "receiver" };
  if (email && !EMAIL.test(email)) return { error: "receiver" };
  if (!UUID.test(s("pickup_city")) || !UUID.test(s("receiver_city"))) return { error: "city" };
  if (grams === null || grams > 30000) return { error: "weight" };
  if (!DATE.test(s("date")) || !isSlot(slot)) return { error: "date" };
  if (!KEY.test(s("key"))) return { error: "failed" };

  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("customer_book_pickup", {
    p_sender_name: s("sender_name"),
    p_sender_phone: senderPhone.data,
    p_pickup_address: s("pickup_address"),
    p_pickup_city: s("pickup_city"),
    p_receiver_name: s("receiver_name"),
    p_receiver_phone: receiverPhone.data,
    p_receiver_address: s("receiver_address"),
    p_receiver_city: s("receiver_city"),
    p_weight_g: grams,
    p_date: s("date"),
    p_slot: slot,
    p_booking_key: s("key"),
    p_receiver_email: email || null,
    p_note: s("note") || null,
  });
  if (error) return { error: sendErrorFrom(error.message) };
  const awb = (data as { awb: string }).awb;
  redirect(`/send/bookings?lang=${lang}&booked=${encodeURIComponent(awb)}`);
}
