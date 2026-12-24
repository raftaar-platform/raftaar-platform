"use server";

import { pkMobile } from "@raftaar/schemas";
import { redirect } from "next/navigation";
import {
  type BookingError,
  bookingErrorFrom,
  codLimitFrom,
  kgToGrams,
  quoteView,
  type QuoteView,
  rupeesToMinor,
  serviceFor,
} from "../../../lib/booking/booking";
import { supabaseServer } from "../../../lib/supabase/server";
import { UUID } from "../../../lib/shared/format";

/** Live price while the seller types. Null when the inputs are not complete yet. */
export async function previewPrice(input: {
  readonly city: string;
  readonly pickupCity: string | null;
  readonly weightKg: string;
  readonly cod: string;
  readonly declared: string;
}): Promise<QuoteView | null> {
  const grams = kgToGrams(input.weightKg);
  const cod = rupeesToMinor(input.cod);
  const declared = rupeesToMinor(input.declared);
  if (!UUID.test(input.city) || !input.pickupCity || grams === null) return null;
  if (cod === null || declared === null) return null;
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("quote_price", {
    p_service: serviceFor(input.city, input.pickupCity),
    p_origin_city: input.pickupCity,
    p_destination_city: input.city,
    p_weight_g: grams,
    p_cod_minor: cod,
    p_declared_minor: declared,
  });
  return error ? null : quoteView(data);
}

export interface BookState {
  readonly error: BookingError | null;
  readonly limitMinor?: number | null;
}

/** Books the parcel. The database checks the seller, the COD limit and the price again. */
export async function bookParcel(_prev: BookState, form: FormData): Promise<BookState> {
  const lang = form.get("lang") === "en" ? "en" : "ur";
  const name = String(form.get("name") ?? "").trim();
  const address = String(form.get("address") ?? "").trim();
  const city = String(form.get("city") ?? "");
  const key = String(form.get("key") ?? "");
  const phone = pkMobile.safeParse(String(form.get("phone") ?? ""));
  const grams = kgToGrams(form.get("weight"));
  const cod = rupeesToMinor(form.get("cod"));
  const declared = rupeesToMinor(form.get("declared"));

  if (name.length < 2 || name.length > 120) return { error: "name" };
  if (!phone.success) return { error: "phone" };
  if (address.length < 5 || address.length > 500) return { error: "address" };
  if (!UUID.test(city)) return { error: "city" };
  if (grams === null) return { error: "weight" };
  if (cod === null || declared === null) return { error: "amount" };

  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("book_parcel", {
    p_receiver_name: name,
    p_receiver_phone: phone.data,
    p_receiver_address: address,
    p_receiver_city: city,
    p_weight_g: grams,
    p_cod_minor: cod,
    p_declared_minor: declared,
    p_booking_key: key,
  });
  if (error) {
    const kind = bookingErrorFrom(error.message);
    return { error: kind, limitMinor: kind === "cod_limit" ? codLimitFrom(error.message) : null };
  }
  const r = data as { awb: string; total_minor: number; cod_minor: number };
  redirect(
    `/seller/book/done?${new URLSearchParams({
      lang,
      awb: r.awb,
      total: String(r.total_minor),
      cod: String(r.cod_minor),
    }).toString()}`,
  );
}
