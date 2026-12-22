/** Pilot seller funnel stages (T-201), in order. "live" = booked in the last 7 days. */
export const PILOT_STAGES = [
  "invited",
  "signed_up",
  "profile",
  "changes_requested",
  "kyc_submitted",
  "approved",
  "booked",
  "live",
] as const;
export type PilotStage = (typeof PILOT_STAGES)[number];

export const PILOT_STAGE_LABEL: Readonly<Record<PilotStage, string>> = {
  invited: "Invited",
  signed_up: "Signed up",
  profile: "Filling profile",
  changes_requested: "KYC changes asked",
  kyc_submitted: "KYC to review",
  approved: "Approved, no booking",
  booked: "Booked before",
  live: "Booking live",
};

/** What the team should do next for a seller at this stage. */
export const PILOT_NEXT_STEP: Readonly<Record<PilotStage, string>> = {
  invited: "Send the invite message; help them sign up with this email.",
  signed_up: "Call and finish the business profile together.",
  profile: "Collect CNIC, NTN/STRN and payout account; submit KYC.",
  changes_requested: "Fix what KYC asked for and resubmit.",
  kyc_submitted: "Review on /admin/kyc.",
  approved: "Import their open orders with the bulk CSV and book the first pickup.",
  booked: "No booking for 7 days: call them.",
  live: "Keep an eye on delivery and payouts.",
};

/** Urdu WhatsApp invite text; the link opens their seller account. */
export function pilotInviteText(business: string, email: string): string {
  return (
    `السلام علیکم ${business}!\n` +
    `رفتار ایکسپریس کے پائلٹ میں خوش آمدید۔ اپنا سیلر اکاؤنٹ اسی ای میل سے بنائیں: ${email}\n` +
    `https://raftaarexpress.pk/seller?lang=ur\n` +
    `مدد کے لیے اسی نمبر پر جواب دیں۔`
  );
}

/** wa.me link for a Pakistani mobile 03xxxxxxxxx, or a plain share link. */
export function whatsappLink(phone: string | null, text: string): string {
  const to = phone && /^03\d{9}$/.test(phone) ? `92${phone.slice(1)}` : "";
  return `https://wa.me/${to}?text=${encodeURIComponent(text)}`;
}
