/** Seller settings (T-108): reads my_seller_settings() defensively. Pure, tested. */
export interface SellerSettings {
  readonly ref: string;
  readonly businessName: string;
  readonly city: string;
  readonly pickupAddress: string;
  readonly phone: string;
  readonly kycStatus: string;
  readonly riskTier: string | null;
  readonly codLimitMinor: number;
  readonly payoutPaused: boolean;
  readonly payout: {
    readonly method: string;
    readonly title: string;
    readonly bank: string | null;
    readonly last4: string;
    readonly verified: boolean;
  } | null;
}

const str = (v: unknown) => (typeof v === "string" ? v : "");

export function parseSettings(v: unknown): SellerSettings | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (typeof o.seller !== "string") return null;
  const p = o.payout && typeof o.payout === "object" ? (o.payout as Record<string, unknown>) : null;
  return {
    ref: str(o.ref),
    businessName: str(o.business_name),
    city: str(o.city),
    pickupAddress: str(o.pickup_address),
    phone: str(o.phone),
    kycStatus: str(o.kyc_status),
    riskTier: typeof o.risk_tier === "string" ? o.risk_tier : null,
    codLimitMinor: Number(o.cod_limit_minor) || 0,
    payoutPaused: o.payout_paused === true,
    payout: p
      ? {
          method: str(p.method),
          title: str(p.title),
          bank: typeof p.bank === "string" ? p.bank : null,
          last4: str(p.last4),
          verified: p.verified === true,
        }
      : null,
  };
}

/** +923001234567 → 03001234567, the way the seller typed it. */
export const toLocalMobile = (e164: string) =>
  /^\+92\d{10}$/.test(e164) ? `0${e164.slice(3)}` : e164;

export type SettingsError = "address" | "phone" | "payout" | "not_approved" | "locked" | "failed";

export function settingsErrorFrom(message: string): SettingsError {
  if (message.includes("BAD_ADDRESS")) return "address";
  if (message.includes("BAD_PHONE")) return "phone";
  if (/BAD_(IBAN|WALLET|TITLE)/.test(message)) return "payout";
  if (message.includes("NOT_APPROVED")) return "not_approved";
  if (message.includes("KYC_LOCKED")) return "locked";
  return "failed";
}

export const SETTINGS_ERRORS: readonly SettingsError[] = [
  "address",
  "phone",
  "payout",
  "not_approved",
  "locked",
  "failed",
];
export const isSettingsError = (v: unknown): v is SettingsError =>
  (SETTINGS_ERRORS as readonly unknown[]).includes(v);
