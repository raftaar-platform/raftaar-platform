/** Home-pickup fee taken at the hub or counter (T-122, ADR 0014). The database checks it all again. */

export type FeeError =
  | "awb"
  | "not_found"
  | "already_paid"
  | "not_collectable"
  | "wallet"
  | "wallet_used"
  | "not_staff"
  | "failed";

export function feeErrorFrom(message: string | null | undefined, code?: string | null): FeeError {
  const m = message ?? "";
  if (code === "23505" || m.includes("counter_tx_wallet_ref")) return "wallet_used";
  if (m.includes("NOT_STAFF_AT_THIS_NODE")) return "not_staff";
  if (m.includes("NOT_FOUND")) return "not_found";
  if (m.includes("ALREADY_PAID")) return "already_paid";
  if (m.includes("NOT_COLLECTABLE")) return "not_collectable";
  if (m.includes("WALLET_DETAILS_REQUIRED")) return "wallet";
  return "failed";
}

export const FEE_TEXT = {
  en: {
    title: "Home pickup fee",
    hint: "When a rider brings a home-pickup parcel, take the fee here before scanning it into the hub.",
    awb: "Tracking number",
    cash: "Cash",
    wallet: "JazzCash / Easypaisa",
    provider: "Wallet",
    ref: "Transaction ID",
    submit: "Take fee and print receipt",
    working: "Saving…",
    errors: {
      awb: "Not a tracking number",
      not_found: "No home-pickup booking with this number",
      already_paid: "Fee already taken at another outlet",
      not_collectable: "This parcel has already moved on",
      wallet: "Enter the wallet and its transaction ID",
      wallet_used: "This transaction ID was already used",
      not_staff: "You do not work at this outlet",
      failed: "Could not save. Try again.",
    } as Record<FeeError, string>,
  },
  ur: {
    title: "گھر سے پک اپ کی فیس",
    hint: "رائیڈر گھر سے پک اپ والا پارسل لائے تو ہب میں اسکین کرنے سے پہلے یہاں فیس لیں۔",
    awb: "ٹریکنگ نمبر",
    cash: "کیش",
    wallet: "جاز کیش / ایزی پیسہ",
    provider: "والیٹ",
    ref: "ٹرانزیکشن آئی ڈی",
    submit: "فیس لیں اور رسید پرنٹ کریں",
    working: "محفوظ ہو رہا ہے…",
    errors: {
      awb: "درست ٹریکنگ نمبر نہیں",
      not_found: "اس نمبر کی گھر سے پک اپ بکنگ نہیں ملی",
      already_paid: "فیس کسی اور آؤٹ لیٹ پر لی جا چکی ہے",
      not_collectable: "یہ پارسل آگے جا چکا ہے",
      wallet: "والیٹ اور اس کی ٹرانزیکشن آئی ڈی لکھیں",
      wallet_used: "یہ ٹرانزیکشن آئی ڈی پہلے استعمال ہو چکی ہے",
      not_staff: "آپ اس آؤٹ لیٹ پر کام نہیں کرتے",
      failed: "محفوظ نہیں ہو سکا، دوبارہ کوشش کریں",
    } as Record<FeeError, string>,
  },
} as const;
