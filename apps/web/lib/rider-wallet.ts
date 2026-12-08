/**
 * Rider wallet screen (T-066, FL-18). Shows what the server already enforces: BR-02 warn at
 * Rs 25,000 and lock at Rs 30,000 cash in hand (ADR 0018), and for freelancers the level limit
 * (ADR 0019). No money rule lives here; the screen only explains it, also when offline.
 */
import { FREELANCE_LEVELS, riderCashStatus, type CashStatus } from "@raftaar/domain";

export interface Wallet {
  readonly employee: boolean;
  readonly level: number | null;
  readonly codDeliveries: number;
  readonly depositMinor: number;
  readonly cashLimitMinor: number | null;
  readonly parcelCap: number | null;
  readonly cashInHandMinor: number;
  readonly codOutMinor: number;
}

const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

export function parseWallet(v: unknown): Wallet | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const level = o.level === null || o.level === undefined ? null : n(o.level);
  return {
    employee: level === null,
    level,
    codDeliveries: n(o.cod_deliveries),
    depositMinor: n(o.deposit_minor),
    cashLimitMinor:
      o.cash_limit_minor === null || o.cash_limit_minor === undefined
        ? null
        : n(o.cash_limit_minor),
    parcelCap: o.parcel_cap === null || o.parcel_cap === undefined ? null : n(o.parcel_cap),
    cashInHandMinor: n(o.cash_in_hand_minor),
    codOutMinor: n(o.cod_out_minor),
  };
}

export interface WalletView {
  /** Company cash rule for every rider (BR-02). */
  readonly cash: CashStatus;
  /** Freelancer only: cash in hand + COD out has reached the level limit (no more COD parcels). */
  readonly atLimit: boolean;
  /** Share of the freelance limit in use, 0..1 (null for employees). */
  readonly used: number | null;
  /** Next freelance level and how many COD deliveries are still needed. */
  readonly next: {
    readonly level: number;
    readonly limitMinor: number;
    readonly left: number;
  } | null;
}

/**
 * `offlineCodMinor` is COD the rider collected on deliveries still waiting on the phone: it is
 * already in his pocket, so the screen counts it before the server does.
 */
export function walletView(w: Wallet, offlineCodMinor = 0): WalletView {
  const inHand = w.cashInHandMinor + Math.max(0, offlineCodMinor);
  const cash = riderCashStatus({ amountMinor: inHand, currency: "PKR" });
  if (w.employee || w.cashLimitMinor === null)
    return { cash, atLimit: false, used: null, next: null };
  const held = inHand + Math.max(0, w.codOutMinor - Math.max(0, offlineCodMinor));
  const used = w.cashLimitMinor > 0 ? Math.min(1, held / w.cashLimitMinor) : 1;
  const nl = FREELANCE_LEVELS.find((l) => l.level === (w.level ?? 0) + 1);
  return {
    cash,
    atLimit: held >= w.cashLimitMinor,
    used,
    next: nl
      ? {
          level: nl.level,
          limitMinor: nl.cashLimit.amountMinor,
          left: Math.max(0, nl.minCodDeliveries - w.codDeliveries),
        }
      : null,
  };
}

export const WALLET_TEXT = {
  en: {
    title: "My cash",
    inHand: "Cash in hand",
    codOut: "COD on parcels with you",
    level: (l: number) => `Level ${l}`,
    limit: "Your limit",
    deposit: "Your deposit",
    cap: (c: number) => `Up to ${c} parcels at a time`,
    next: (l: number, left: number, rs: string) =>
      left > 0
        ? `${left} more COD deliveries to reach level ${l} (${rs})`
        : `Level ${l} (${rs}) from tomorrow`,
    ok: "All good. Hand all cash to the hub at the end of the day.",
    warn: "Cash is getting high. Hand it to the hub soon.",
    locked: "Cash limit reached. Hand your cash to the hub now — no new COD parcels until you do.",
    atLimit: "You are at your limit. Deliver or hand in cash before taking more COD parcels.",
    offline: (t: string) => `No signal — numbers from ${t}, plus deliveries saved on this phone.`,
  },
  ur: {
    title: "میرا کیش",
    inHand: "ہاتھ میں کیش",
    codOut: "ساتھ موجود پارسلوں کا COD",
    level: (l: number) => `لیول ${l}`,
    limit: "آپ کی حد",
    deposit: "آپ کی سیکیورٹی",
    cap: (c: number) => `ایک وقت میں زیادہ سے زیادہ ${c} پارسل`,
    next: (l: number, left: number, rs: string) =>
      left > 0 ? `لیول ${l} (${rs}) کے لیے ${left} مزید COD ڈیلیوریاں` : `کل سے لیول ${l} (${rs})`,
    ok: "سب ٹھیک ہے۔ دن کے آخر میں سارا کیش ہب پر جمع کرائیں۔",
    warn: "کیش زیادہ ہو رہا ہے۔ جلد ہب پر جمع کرائیں۔",
    locked:
      "کیش کی حد پوری ہو گئی۔ ابھی ہب پر کیش جمع کرائیں — اس کے بغیر نیا COD پارسل نہیں ملے گا۔",
    atLimit: "آپ اپنی حد پر ہیں۔ مزید COD پارسل سے پہلے ڈیلیوری کریں یا کیش جمع کرائیں۔",
    offline: (t: string) => `سگنل نہیں — ${t} کے نمبر، اور اس فون میں محفوظ ڈیلیوریاں شامل۔`,
  },
} as const;
