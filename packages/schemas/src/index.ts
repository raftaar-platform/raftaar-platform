/**
 * Input checks (T-034). One set of rules for every screen and function, written to match
 * the database CHECK constraints so a form never accepts what the database will reject.
 * Messages are short and plain; screens translate them by key.
 */
import { EXPIRY_REQUIRED, isValidAwb, RIDER_DOC_KINDS } from "@raftaar/domain";
import { z } from "zod";

/** Pakistani mobile in any common form -> E.164 (+923XXXXXXXXX), as parcels.receiver_phone stores it. */
export const pkMobile = z
  .string()
  .transform((s) => s.replace(/[\s()-]/g, ""))
  .transform((s) =>
    s.startsWith("0092") ? `+92${s.slice(4)}` : s.startsWith("03") ? `+92${s.slice(1)}` : s,
  )
  .pipe(z.string().regex(/^\+923\d{9}$/, "Enter a mobile number like 03001234567"));

export const email = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[^@\s]+@[^@\s]+\.[^@\s]+$/, "Enter a valid email address");

/** Whole rupees typed by a person -> paisa (minor units). */
export const rupees = z.coerce
  .number({ error: "Enter an amount in rupees" })
  .int("Use whole rupees")
  .min(0, "Amount cannot be negative")
  .max(10_000_000, "Amount is too large")
  .transform((rs) => rs * 100);

export const weightGrams = z.coerce
  .number({ error: "Enter the weight" })
  .int("Use whole grams")
  .min(1, "Weight must be at least 1 g")
  .max(100_000, "Maximum weight is 100 kg");

const text = (min: number, max: number, what: string) =>
  z.string().trim().min(min, `${what} is too short`).max(max, `${what} is too long`);

export const uuid = z.uuid("Choose an option from the list");

/** Seller booking form (FL-04). */
export const bookingInput = z.object({
  receiverName: text(2, 120, "Name"),
  receiverPhone: pkMobile,
  receiverEmail: email.optional(),
  receiverAddress: text(5, 500, "Address"),
  receiverCityId: uuid,
  service: z.enum(["intra_city", "inter_city"]),
  weightGrams,
  codAmountMinor: rupees.default(0),
  declaredValueMinor: rupees.default(0),
});
export type BookingInput = z.infer<typeof bookingInput>;

/** Tracking box: tolerant of spaces, dashes and lower case; check digit must be right. */
export const awbInput = z
  .string()
  .transform((s) => s.replace(/[\s-]/g, "").toUpperCase())
  .refine((s) => s.length > 0, "Enter your tracking number")
  .refine(isValidAwb, "That tracking number doesn't look right");

/** Email OTP login (T-050): step 1 asks for the email, step 2 for the 6-digit code. */
export const loginEmailInput = z.object({ email });
export const loginCodeInput = z.object({
  email,
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Enter the 6-digit code from your email"),
});

/** Rider document upload (T-073). File itself goes to the private bucket. */
export const riderDocumentInput = z
  .object({
    kind: z.enum(RIDER_DOC_KINDS),
    numberLast4: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[0-9A-Z]{4}$/, "Enter the last 4 characters of the document number")
      .optional(),
    expiresOn: z.iso.date("Enter the expiry date").optional(),
    fileName: z
      .string()
      .regex(/^[A-Za-z0-9._-]{1,80}$/, "Rename the file using letters and numbers only"),
  })
  .superRefine((d, ctx) => {
    if (EXPIRY_REQUIRED.has(d.kind) && !d.expiresOn) {
      ctx.addIssue({
        code: "custom",
        path: ["expiresOn"],
        message: "This document needs its expiry date",
      });
    }
  });

const lat = z.number().min(-90).max(90);
const lng = z.number().min(-180).max(180);

/** Home pickup request (FL pickup): official price or the customer's own offer. */
export const pickupRequestInput = z
  .object({
    pickupAddress: text(5, 500, "Pickup address"),
    pickupLat: lat,
    pickupLng: lng,
    dropAddress: text(5, 500, "Delivery address"),
    dropCityId: uuid,
    weightGrams,
    codAmountMinor: rupees.default(0),
    pricingMode: z.enum(["OFFICIAL", "CUSTOMER_OFFER"]),
    offeredPriceMinor: rupees.optional(),
  })
  .superRefine((d, ctx) => {
    if (d.pricingMode === "CUSTOMER_OFFER" && !(d.offeredPriceMinor && d.offeredPriceMinor > 0)) {
      ctx.addIssue({
        code: "custom",
        path: ["offeredPriceMinor"],
        message: "Enter the price you offer",
      });
    }
  });

// ---------------------------------------------------------------------------
// Seller sign-up and KYC (T-052). Same rules as the database functions.

/** Shop profile, as public.save_seller_profile checks it. */
export const sellerProfileInput = z.object({
  businessName: z.string().trim().min(2, "Enter the shop name").max(160, "Shop name is too long"),
  cityId: z.uuid("Choose a city"),
  pickupAddress: z
    .string()
    .trim()
    .min(10, "Write the full pickup address")
    .max(300, "Address is too long"),
  phone: pkMobile,
});

/** CNIC in any common form (with or without dashes) -> 13 digits. */
export const cnicInput = z
  .string()
  .transform((s) => s.replace(/[\s-]/g, ""))
  .pipe(z.string().regex(/^\d{13}$/, "Enter the 13-digit CNIC number"));

export const PAYOUT_METHODS = ["raast", "bank_transfer", "jazzcash", "easypaisa"] as const;

/** Payout account: IBAN for bank and Raast, mobile wallet number for JazzCash and Easypaisa. */
export const payoutAccountInput = z
  .object({
    method: z.enum(PAYOUT_METHODS, { error: "Choose how you want to be paid" }),
    title: z.string().trim().min(3, "Enter the account title").max(120),
    bank: z.string().trim().max(80).optional(),
    number: z.string().transform((s) => s.replace(/[\s-]/g, "").toUpperCase()),
  })
  .superRefine((v, ctx) => {
    const wallet = v.method === "jazzcash" || v.method === "easypaisa";
    const ok = wallet
      ? /^(?:\+?92|0)?3\d{9}$/.test(v.number)
      : /^PK\d{2}[A-Z]{4}\d{16}$/.test(v.number);
    if (!ok) {
      ctx.addIssue({
        code: "custom",
        path: ["number"],
        message: wallet
          ? "Enter the wallet mobile number like 03001234567"
          : "Enter the 24-character IBAN starting with PK",
      });
    }
  });

/** KYC file: a JPG or PNG photo up to 5 MB, as the private bucket allows (T-100: no PDFs). */
export const KYC_FILE_TYPES = ["image/jpeg", "image/png"] as const;
export const KYC_FILE_MAX_BYTES = 5 * 1024 * 1024;
export const kycFileInput = z.object({
  type: z.enum(KYC_FILE_TYPES, { error: "Upload a JPG or PNG photo" }),
  size: z
    .number()
    .int()
    .min(1, "The file is empty")
    .max(KYC_FILE_MAX_BYTES, "The file is over 5 MB"),
});
