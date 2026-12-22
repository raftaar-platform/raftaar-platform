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

export interface PilotDaily {
  readonly business_name: string;
  readonly contact_phone: string | null;
  readonly seller_no: number | null;
  readonly booked: number;
  readonly delivered: number;
  readonly cod_delivered_minor: number;
  readonly failed: number;
  readonly open: number;
}

/** Week-1 parallel run: the Urdu end-of-day WhatsApp update for one pilot seller. */
export function dailyUpdateText(d: PilotDaily, day: string): string {
  const cod = Math.round(d.cod_delivered_minor / 100).toLocaleString("en-PK");
  return (
    `${d.business_name} — رفتار ایکسپریس، ${day}\n` +
    `آج بک ہوئے: ${d.booked}\n` +
    `آج ڈیلیور ہوئے: ${d.delivered} (COD Rs ${cod})\n` +
    `ڈیلیوری نہ ہو سکی: ${d.failed}\n` +
    `ابھی راستے میں: ${d.open}\n` +
    `تفصیل: https://raftaarexpress.pk/seller/parcels`
  );
}

export interface GoLiveInput {
  readonly corridors: readonly { active: boolean; contract_active: boolean; delivered: number }[];
  readonly finance_users: number;
  readonly riders_active: number;
  readonly active_rate_card: boolean;
  readonly open_alerts: number;
  readonly staff_ready: number;
  readonly staff_total: number;
  readonly pilots_live: number;
}

/** The go-live gate (T-202). Each item passes or fails; all must pass to start. */
export function goLiveChecks(
  x: GoLiveInput,
): { key: string; label: string; ok: boolean; detail: string }[] {
  const ready = x.corridors.filter((c) => c.active && c.contract_active);
  return [
    {
      key: "corridors",
      label: "Two corridors active with an active carrier contract",
      ok: ready.length >= 2,
      detail: `${ready.length} ready`,
    },
    {
      key: "rate",
      label: "Active rate card",
      ok: x.active_rate_card,
      detail: x.active_rate_card ? "yes" : "none active",
    },
    {
      key: "finance",
      label: "Two finance users (maker-checker)",
      ok: x.finance_users >= 2,
      detail: `${x.finance_users}`,
    },
    {
      key: "riders",
      label: "At least two active riders",
      ok: x.riders_active >= 2,
      detail: `${x.riders_active}`,
    },
    {
      key: "training",
      label: "All staff passed their SOP checks",
      ok: x.staff_total > 0 && x.staff_ready === x.staff_total,
      detail: `${x.staff_ready} of ${x.staff_total}`,
    },
    {
      key: "pilots",
      label: "At least 10 pilot sellers booking live",
      ok: x.pilots_live >= 10,
      detail: `${x.pilots_live}`,
    },
    {
      key: "alerts",
      label: "No open system alerts",
      ok: x.open_alerts === 0,
      detail: `${x.open_alerts} open`,
    },
  ];
}

/** Done-when for T-202: parcels delivered end to end on at least two corridors. */
export const corridorsFlowing = (cs: readonly { delivered: number }[]): number =>
  cs.filter((c) => c.delivered > 0).length;
