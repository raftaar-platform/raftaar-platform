"use server";

import { pickedFile } from "../../../components/ui/PhotoPick";
import { cnicInput, kycFileInput, payoutAccountInput, sellerProfileInput } from "@raftaar/schemas";
import { redirect } from "next/navigation";
import { checkCnicPhoto } from "../../../lib/admin/cnic-photo";
import type { OnboardingError } from "../../../lib/seller/onboarding-text";
import { ownedSellerId } from "../../../lib/seller/onboarding-data";
import { supabaseServer } from "../../../lib/supabase/server";

const DOC_KINDS = ["cnic_front", "cnic_back"] as const;
type DocKind = (typeof DOC_KINDS)[number];

const langOf = (form: FormData) => (form.get("lang") === "en" ? "en" : "ur");

function back(form: FormData, extra: { error?: OnboardingError; ok?: string }): never {
  const p = new URLSearchParams({ lang: langOf(form) });
  if (extra.error) p.set("error", extra.error);
  if (extra.ok) p.set("ok", extra.ok);
  redirect(`/seller/onboarding?${p.toString()}`);
}

/** Maps a database refusal to a message key; never shows raw database text. */
function errorFor(message: string | undefined, fallback: OnboardingError): OnboardingError {
  if (!message) return fallback;
  if (message.includes("KYC_LOCKED")) return "locked";
  if (message.includes("KYC_INCOMPLETE")) return "incomplete";
  if (message.includes("BAD_CNIC")) return "cnic";
  if (/BAD_(IBAN|WALLET|TITLE)/.test(message)) return "payout";
  if (/BAD_(PHONE|CITY)/.test(message)) return "profile";
  if (/BAD_(NTN|STRN)/.test(message)) return "tax";
  return fallback;
}

export async function saveProfile(form: FormData): Promise<void> {
  const parsed = sellerProfileInput.safeParse({
    businessName: form.get("businessName"),
    cityId: form.get("cityId"),
    pickupAddress: form.get("pickupAddress"),
    phone: form.get("phone"),
  });
  if (!parsed.success) back(form, { error: "profile" });
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("save_seller_profile", {
    p_business_name: parsed.data.businessName,
    p_city: parsed.data.cityId,
    p_pickup_address: parsed.data.pickupAddress,
    p_phone: parsed.data.phone,
  });
  if (error) back(form, { error: errorFor(error.message, "failed") });
  back(form, { ok: "profile" });
}

export async function saveCnic(form: FormData): Promise<void> {
  const parsed = cnicInput.safeParse(form.get("cnic"));
  if (!parsed.success) back(form, { error: "cnic" });
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("submit_seller_cnic", { p_cnic: parsed.data });
  if (error) back(form, { error: errorFor(error.message, "failed") });
  if (data === "duplicate") back(form, { error: "duplicate" });
  back(form, { ok: "cnic" });
}

/** Uploads into the private bucket under <seller id>/<kind>/, then records it. */
export async function uploadDocument(form: FormData): Promise<void> {
  const kind = String(form.get("kind")) as DocKind;
  const file = pickedFile(form, "file");
  if (!DOC_KINDS.includes(kind) || !file) back(form, { error: "file" });
  const checked = kycFileInput.safeParse({ type: file.type, size: file.size });
  if (!checked.success) back(form, { error: "file" });
  // Look at the real bytes: card-shaped JPEG or PNG only (T-100).
  const bytes = new Uint8Array(await file.arrayBuffer());
  const photo = checkCnicPhoto(bytes);
  if (!photo.ok) back(form, { error: photo.reason === "not_image" ? "file" : "cnic_photo" });

  const supabase = await supabaseServer();
  const sellerId = await ownedSellerId(supabase);
  if (!sellerId) back(form, { error: "profile" });

  const ext = photo.type === "image/png" ? "png" : "jpg";
  const path = `${sellerId}/${kind}/${crypto.randomUUID()}.${ext}`;
  const { error: upError } = await supabase.storage
    .from("seller-kyc")
    .upload(path, bytes, { contentType: photo.type, upsert: false });
  if (upError) back(form, { error: "file" });
  const { error } = await supabase.rpc("add_seller_document", { p_kind: kind, p_file_path: path });
  if (error) back(form, { error: errorFor(error.message, "file") });
  back(form, { ok: kind });
}

export async function savePayout(form: FormData): Promise<void> {
  const parsed = payoutAccountInput.safeParse({
    method: form.get("method"),
    title: form.get("title"),
    bank: form.get("bank") || undefined,
    number: form.get("number"),
  });
  if (!parsed.success) back(form, { error: "payout" });
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("set_seller_payout_account", {
    p_method: parsed.data.method,
    p_title: parsed.data.title,
    p_bank: parsed.data.bank ?? null,
    p_number: parsed.data.number,
  });
  if (error) back(form, { error: errorFor(error.message, "payout") });
  back(form, { ok: "payout" });
}

export async function submitForReview(form: FormData): Promise<void> {
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("submit_seller_kyc");
  if (error) back(form, { error: errorFor(error.message, "failed") });
  back(form, { ok: "submitted" });
}

/** NTN and STRN (T-177): required by FBR before a courier may serve a seller. */
export async function saveTaxIds(form: FormData): Promise<void> {
  const ntn = String(form.get("ntn") ?? "").trim();
  const strn = String(form.get("strn") ?? "").trim();
  if (!ntn || !strn || ntn.length > 20 || strn.length > 20) back(form, { error: "tax" });
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("set_my_tax_ids", { p_ntn: ntn, p_strn: strn });
  if (error) back(form, { error: errorFor(error.message, "tax") });
  back(form, { ok: "tax" });
}
