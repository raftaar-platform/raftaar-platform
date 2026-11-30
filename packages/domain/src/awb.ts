/**
 * Air Waybill (tracking) numbers.
 *
 * Format: "RE" + ISO 3166-1 alpha-2 country + 9-digit serial + 1 Luhn check digit.
 * Example: REPK0000000018 -> serial 000000001, check digit 8.
 *
 * The check digit catches every single-digit typo and almost all adjacent swaps,
 * which matters at counters and hubs where numbers are often typed by hand.
 */

export const AWB_COUNTRIES = ["PK", "SA", "AE", "BD", "MY"] as const;
export type AwbCountry = (typeof AWB_COUNTRIES)[number];

const AWB_PATTERN = /^RE(PK|SA|AE|BD|MY)(\d{9})(\d)$/;
const MAX_SERIAL = 999_999_999;

export class AwbError extends Error {
  override readonly name = "AwbError";
}

/** Luhn check digit for a string of digits. */
export function luhnCheckDigit(digits: string): number {
  if (!/^\d+$/.test(digits)) throw new AwbError("Luhn input must be digits only");
  let sum = 0;
  let double = true; // rightmost payload digit is doubled when a check digit is appended
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = Number(digits[i]);
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return (10 - (sum % 10)) % 10;
}

export function formatAwb(country: AwbCountry, serial: number): string {
  if (!Number.isSafeInteger(serial) || serial < 1 || serial > MAX_SERIAL) {
    throw new AwbError(`Serial must be an integer between 1 and ${MAX_SERIAL}`);
  }
  const body = String(serial).padStart(9, "0");
  return `RE${country}${body}${luhnCheckDigit(body)}`;
}

export interface ParsedAwb {
  readonly country: AwbCountry;
  readonly serial: number;
}

/** Normalises user input (spaces, dashes, lower case) and validates the check digit. */
export function parseAwb(input: string): ParsedAwb {
  const normalised = input.replace(/[\s-]/g, "").toUpperCase();
  const match = AWB_PATTERN.exec(normalised);
  if (!match) throw new AwbError(`"${input}" is not a valid AWB format`);
  const country = match[1] as AwbCountry;
  const body = match[2] as string;
  const check = match[3] as string;
  if (luhnCheckDigit(body) !== Number(check)) {
    throw new AwbError(`"${input}" has a wrong check digit — please re-check the number`);
  }
  return { country, serial: Number(body) };
}

export function isValidAwb(input: string): boolean {
  try {
    parseAwb(input);
    return true;
  } catch {
    return false;
  }
}
