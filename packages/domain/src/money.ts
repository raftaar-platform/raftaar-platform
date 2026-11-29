/**
 * Money is always stored as an integer number of minor units (paisa, halala, fils,
 * poisha, sen) plus an ISO 4217 currency code. Floating-point amounts are never accepted.
 */

export const SUPPORTED_CURRENCIES = ["PKR", "SAR", "AED", "BDT", "MYR"] as const;
export type CurrencyCode = (typeof SUPPORTED_CURRENCIES)[number];

/** Minor units per major unit. All supported currencies use 2 decimals. */
const MINOR_UNITS: Record<CurrencyCode, number> = {
  PKR: 100,
  SAR: 100,
  AED: 100,
  BDT: 100,
  MYR: 100,
};

export interface Money {
  readonly amountMinor: number;
  readonly currency: CurrencyCode;
}

export class MoneyError extends Error {
  override readonly name = "MoneyError";
}

function assertSafeInteger(value: number, label: string): void {
  if (!Number.isSafeInteger(value)) {
    throw new MoneyError(`${label} must be a safe integer of minor units, got ${value}`);
  }
}

export function isCurrencyCode(value: string): value is CurrencyCode {
  return (SUPPORTED_CURRENCIES as readonly string[]).includes(value);
}

export function money(amountMinor: number, currency: CurrencyCode): Money {
  assertSafeInteger(amountMinor, "amountMinor");
  return Object.freeze({ amountMinor, currency });
}

/** Build from a major-unit amount given as a decimal string, e.g. "1250.50". */
export function moneyFromMajor(major: string, currency: CurrencyCode): Money {
  const match = /^(-)?(\d+)(?:\.(\d{1,2}))?$/.exec(major.trim());
  if (!match) throw new MoneyError(`Invalid amount "${major}"`);
  const [, sign, whole = "0", frac = ""] = match;
  const minor = Number(whole) * MINOR_UNITS[currency] + Number(frac.padEnd(2, "0"));
  return money(sign ? -minor : minor, currency);
}

function assertSameCurrency(a: Money, b: Money): void {
  if (a.currency !== b.currency) {
    throw new MoneyError(`Currency mismatch: ${a.currency} vs ${b.currency}`);
  }
}

export function add(a: Money, b: Money): Money {
  assertSameCurrency(a, b);
  return money(a.amountMinor + b.amountMinor, a.currency);
}

export function subtract(a: Money, b: Money): Money {
  assertSameCurrency(a, b);
  return money(a.amountMinor - b.amountMinor, a.currency);
}

export function compare(a: Money, b: Money): -1 | 0 | 1 {
  assertSameCurrency(a, b);
  return a.amountMinor === b.amountMinor ? 0 : a.amountMinor < b.amountMinor ? -1 : 1;
}

/**
 * Apply a percentage given in basis points (1% = 100 bps) with banker's rounding,
 * so repeated discount/fee calculations do not drift in one direction.
 */
export function percentOf(base: Money, basisPoints: number): Money {
  assertSafeInteger(basisPoints, "basisPoints");
  const exact = (base.amountMinor * basisPoints) / 10_000;
  const floor = Math.floor(exact);
  const diff = exact - floor;
  let rounded: number;
  if (diff > 0.5) rounded = floor + 1;
  else if (diff < 0.5) rounded = floor;
  else rounded = floor % 2 === 0 ? floor : floor + 1;
  return money(rounded, base.currency);
}

export function formatMoney(m: Money, locale = "en-PK"): string {
  return new Intl.NumberFormat(locale, { style: "currency", currency: m.currency }).format(
    m.amountMinor / MINOR_UNITS[m.currency],
  );
}
