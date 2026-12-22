import type { SupabaseClient } from "@supabase/supabase-js";

export type KycStatus = "draft" | "submitted" | "changes_requested" | "approved" | "rejected";

export interface OnboardingState {
  readonly sellerId: string | null;
  /** Reference such as RXS-000123, given as soon as the shop details are saved. */
  readonly applicationRef: string | null;
  readonly businessName: string;
  readonly cityId: string;
  readonly pickupAddress: string;
  /** Shown as typed locally: 03XXXXXXXXX. */
  readonly phone: string;
  readonly kycStatus: KycStatus;
  readonly note: string | null;
  readonly cnicLast4: string | null;
  readonly docs: { readonly cnic_front: boolean; readonly cnic_back: boolean };
  readonly payout: { readonly method: string; readonly last4: string } | null;
  /** FBR registration (T-177): NTN and sales tax registration number. */
  readonly ntn: string;
  readonly strn: string;
  readonly cities: readonly { readonly id: string; readonly name: string }[];
}

/** +923001234567 -> 03001234567 for the form. */
export const localPhone = (e164: string | null | undefined): string =>
  e164?.startsWith("+92") ? `0${e164.slice(3)}` : (e164 ?? "");

/** Which steps are done, in order: profile, CNIC (number and both photos), payout, tax registration. */
export function stepsDone(s: OnboardingState): readonly [boolean, boolean, boolean, boolean] {
  return [
    Boolean(s.sellerId && s.pickupAddress && s.phone && s.cityId),
    Boolean(s.cnicLast4 && s.docs.cnic_front && s.docs.cnic_back),
    Boolean(s.payout),
    Boolean(s.ntn && s.strn),
  ];
}

export const canEdit = (s: OnboardingState): boolean =>
  s.kycStatus === "draft" || s.kycStatus === "changes_requested";

export async function ownedSellerId(supabase: SupabaseClient): Promise<string | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase
    .from("role_assignments")
    .select("seller_id")
    .eq("profile_id", user.id)
    .eq("role", "seller_owner")
    .is("revoked_at", null)
    .not("seller_id", "is", null)
    .limit(1)
    .maybeSingle();
  return (data?.seller_id as string | undefined) ?? null;
}

/** Everything the onboarding screen needs, read with the person's own session (RLS). */
export async function loadOnboarding(supabase: SupabaseClient): Promise<OnboardingState> {
  const sellerId = await ownedSellerId(supabase);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const [cities, seller, docs, payout, cnic] = await Promise.all([
    supabase.from("cities").select("id, name").order("name"),
    sellerId
      ? supabase
          .from("sellers")
          .select(
            "application_ref, business_name, pickup_city_id, pickup_address, phone, kyc_status, kyc_note, ntn, strn",
          )
          .eq("id", sellerId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    sellerId
      ? supabase.from("seller_documents").select("kind").eq("seller_id", sellerId)
      : Promise.resolve({ data: [] as { kind: string }[] }),
    sellerId
      ? supabase
          .from("seller_payout_accounts")
          .select("method, account_last4")
          .eq("seller_id", sellerId)
          .eq("is_default", true)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    user
      ? supabase
          .from("identity_documents")
          .select("number_last4")
          .eq("profile_id", user.id)
          .eq("kind", "cnic")
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const kinds = new Set((docs.data ?? []).map((d) => d.kind));
  const s = seller.data as {
    application_ref: string;
    business_name: string;
    pickup_city_id: string | null;
    pickup_address: string | null;
    phone: string | null;
    kyc_status: KycStatus;
    kyc_note: string | null;
    ntn: string | null;
    strn: string | null;
  } | null;
  const p = payout.data as { method: string; account_last4: string } | null;
  return {
    sellerId,
    applicationRef: s?.application_ref ?? null,
    businessName: s?.business_name ?? "",
    cityId: s?.pickup_city_id ?? "",
    pickupAddress: s?.pickup_address ?? "",
    phone: localPhone(s?.phone),
    kycStatus: s?.kyc_status ?? "draft",
    note: s?.kyc_note ?? null,
    cnicLast4: (cnic.data as { number_last4: string } | null)?.number_last4 ?? null,
    docs: { cnic_front: kinds.has("cnic_front"), cnic_back: kinds.has("cnic_back") },
    payout: p ? { method: p.method, last4: p.account_last4 } : null,
    ntn: s?.ntn ?? "",
    strn: s?.strn ?? "",
    cities: (cities.data ?? []) as { id: string; name: string }[],
  };
}
