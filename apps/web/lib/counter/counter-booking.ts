/** Walk-in counter booking (T-060, ADR 0012). Pure helpers; the database checks everything again. */

export type PayMethod = "cash" | "wallet";
export type WalletProvider = "jazzcash" | "easypaisa";
export const WALLET_PROVIDERS: readonly WalletProvider[] = ["jazzcash", "easypaisa"];

export type CounterError =
  | "sender"
  | "receiver"
  | "phone"
  | "address"
  | "city"
  | "weight"
  | "amount"
  | "wallet"
  | "wallet_used"
  | "not_staff"
  | "no_rates"
  | "failed";

/** One-step payment choice on the counter (T-551): cash, or a wallet picked directly. */
export type PayChoice = "cash" | WalletProvider;
export const PAY_CHOICES: readonly PayChoice[] = ["cash", ...WALLET_PROVIDERS];
export const WALLET_LABEL: Record<WalletProvider, string> = {
  jazzcash: "JazzCash",
  easypaisa: "Easypaisa",
};
/** The form fields the existing counter actions read (method, provider). */
export function payFields(choice: PayChoice): {
  method: PayMethod;
  provider: WalletProvider | null;
} {
  return choice === "cash"
    ? { method: "cash", provider: null }
    : { method: "wallet", provider: choice };
}
/** Every wallet we take today needs its transaction ID; cash never does. */
export const needsRef = (choice: PayChoice): boolean => choice !== "cash";

export const isWalletProvider = (v: unknown): v is WalletProvider =>
  v === "jazzcash" || v === "easypaisa";

/** Wallet transaction IDs: 6–40 letters, digits or dashes, stored upper-case. */
export function cleanWalletRef(v: unknown): string | null {
  const s = String(v ?? "")
    .trim()
    .toUpperCase();
  return /^[A-Z0-9-]{6,40}$/.test(s) ? s : null;
}

export function counterErrorFrom(
  message: string | null | undefined,
  code?: string | null,
): CounterError {
  const m = message ?? "";
  if (code === "23505" || m.includes("counter_tx_wallet_ref")) return "wallet_used";
  if (m.includes("NOT_STAFF_AT_THIS_NODE")) return "not_staff";
  if (m.includes("SENDER_REQUIRED")) return "sender";
  if (m.includes("WALLET_DETAILS_REQUIRED")) return "wallet";
  if (m.includes("WEIGHT_OUT_OF_RANGE")) return "weight";
  if (m.includes("UNKNOWN_CITY") || m.includes("INTERNATIONAL")) return "city";
  if (m.includes("AMOUNT_NEGATIVE")) return "amount";
  if (m.includes("receiver_phone")) return "phone";
  if (m.includes("receiver_address")) return "address";
  if (m.includes("receiver_name")) return "receiver";
  if (m.includes("NO_ACTIVE_PRICING") || m.includes("NO_RATE")) return "no_rates";
  return "failed";
}

export interface Receipt {
  readonly receiptNo: number;
  readonly paidAt: string;
  readonly method: PayMethod;
  readonly walletProvider: WalletProvider | null;
  readonly walletRef: string | null;
  readonly node: string;
  readonly originCity: string;
  readonly awb: string;
  readonly service: string;
  readonly weightG: number;
  readonly senderName: string;
  readonly senderPhone: string;
  readonly receiverName: string;
  readonly receiverPhone: string;
  readonly receiverAddress: string;
  readonly destinationCity: string;
  readonly deliveryMinor: number;
  readonly taxMinor: number;
  readonly totalMinor: number;
  readonly takenBy: string;
}

const s = (v: unknown) => (typeof v === "string" ? v : "");
const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

export function parseReceipt(raw: unknown): Receipt | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const q = (r.quote ?? {}) as Record<string, unknown>;
  if (!s(r.awb) || !Number.isInteger(Number(r.receipt_no))) return null;
  const method = r.method === "wallet" ? "wallet" : "cash";
  return {
    receiptNo: n(r.receipt_no),
    paidAt: s(r.paid_at),
    method,
    walletProvider: isWalletProvider(r.wallet_provider) ? r.wallet_provider : null,
    walletRef: s(r.wallet_ref) || null,
    node: s(r.node),
    originCity: s(r.origin_city),
    awb: s(r.awb),
    service: s(r.service),
    weightG: n(r.weight_g),
    senderName: s(r.sender_name),
    senderPhone: s(r.sender_phone),
    receiverName: s(r.receiver_name),
    receiverPhone: s(r.receiver_phone),
    receiverAddress: s(r.receiver_address),
    destinationCity: s(r.destination_city),
    deliveryMinor: n(r.total_minor) - n(q.tax_minor),
    taxMinor: n(q.tax_minor),
    totalMinor: n(r.total_minor),
    takenBy: s(r.taken_by),
  };
}

/** Receipt number as printed: RXR-000123. */
export const receiptLabel = (no: number) => `RXR-${String(no).padStart(6, "0")}`;
