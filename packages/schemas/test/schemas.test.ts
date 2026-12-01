import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { formatAwb, RIDER_DOC_KINDS } from "@raftaar/domain";
import { describe, expect, it } from "vitest";
import {
  awbInput,
  bookingInput,
  email,
  loginCodeInput,
  loginEmailInput,
  pickupRequestInput,
  pkMobile,
  riderDocumentInput,
  rupees,
  weightGrams,
} from "../src/index.js";

const CITY = "0b6f2c1e-8a3d-4c55-9a77-3e2d1f0a9b11"; // fake id
const migrations = join(dirname(fileURLToPath(import.meta.url)), "../../../supabase/migrations");
const sqlOf = (suffix: string): string => {
  const f = readdirSync(migrations).find((x) => x.endsWith(suffix));
  if (!f) throw new Error(suffix);
  return readFileSync(join(migrations, f), "utf8");
};

describe("phone, email, money, weight", () => {
  it.each([
    ["03001234567", "+923001234567"],
    ["0300-123 4567", "+923001234567"],
    ["+923001234567", "+923001234567"],
    ["00923001234567", "+923001234567"],
  ])("accepts %s as %s", (raw, out) => {
    expect(pkMobile.parse(raw)).toBe(out);
  });

  it.each(["0300123456", "04235551234", "+44 7700 900123", "abc"])("rejects %s", (raw) => {
    expect(pkMobile.safeParse(raw).success).toBe(false);
  });

  it("stored phone matches the database rule for receiver_phone", () => {
    const rule = /receiver_phone\s+text not null check \(receiver_phone ~ '([^']+)'\)/.exec(
      sqlOf("_parcels_core.sql"),
    )?.[1];
    expect(rule).toBeDefined();
    expect(new RegExp(rule ?? "^$").test(pkMobile.parse("03001234567"))).toBe(true);
  });

  it("cleans emails", () => {
    expect(email.parse("  Ahmed@Example.COM ")).toBe("ahmed@example.com");
    expect(email.safeParse("ahmed@").success).toBe(false);
  });

  it("turns rupees into paisa and refuses fractions or negatives", () => {
    expect(rupees.parse("2450")).toBe(245_000);
    expect(rupees.safeParse("12.5").success).toBe(false);
    expect(rupees.safeParse(-1).success).toBe(false);
  });

  it("weight limits match the database (1 g to 100 kg)", () => {
    expect(sqlOf("_parcels_core.sql")).toMatch(
      /weight_grams\s+int not null check \(weight_grams between 1 and 100000\)/,
    );
    expect(weightGrams.parse("1")).toBe(1);
    expect(weightGrams.parse(100_000)).toBe(100_000);
    expect(weightGrams.safeParse(0).success).toBe(false);
    expect(weightGrams.safeParse(100_001).success).toBe(false);
  });
});

describe("booking form", () => {
  const ok = {
    receiverName: "Ahmed",
    receiverPhone: "03001234567",
    receiverAddress: "House 1, Street 2, G-9",
    receiverCityId: CITY,
    service: "inter_city",
    weightGrams: "750",
    codAmountMinor: "2450",
  };

  it("accepts a normal booking and fills defaults", () => {
    const b = bookingInput.parse(ok);
    expect(b).toMatchObject({
      receiverPhone: "+923001234567",
      weightGrams: 750,
      codAmountMinor: 245_000,
      declaredValueMinor: 0,
    });
  });

  it("reports every problem at once, by field", () => {
    const r = bookingInput.safeParse({
      ...ok,
      receiverName: "A",
      receiverAddress: "x",
      receiverCityId: "nope",
    });
    expect(r.success).toBe(false);
    const fields = r.error?.issues.map((i) => i.path[0]);
    expect(fields).toEqual(
      expect.arrayContaining(["receiverName", "receiverAddress", "receiverCityId"]),
    );
  });
});

describe("tracking number", () => {
  it("accepts a real number written loosely", () => {
    const awb = formatAwb("PK", 18);
    expect(awbInput.parse(` ${awb.slice(0, 6).toLowerCase()}-${awb.slice(6)} `)).toBe(awb);
  });
  it("rejects empty and wrong check digits", () => {
    expect(awbInput.safeParse("").success).toBe(false);
    expect(awbInput.safeParse("REPK0000000019").success).toBe(false);
  });
});

describe("email OTP login", () => {
  it("needs a valid email, then a 6-digit code", () => {
    expect(loginEmailInput.parse({ email: "Ahmed@Example.com" }).email).toBe("ahmed@example.com");
    expect(loginCodeInput.parse({ email: "ahmed@example.com", code: " 482913 " }).code).toBe(
      "482913",
    );
    expect(loginCodeInput.safeParse({ email: "ahmed@example.com", code: "48291" }).success).toBe(
      false,
    );
  });
});

describe("rider document upload", () => {
  it("document kinds match the database enum", () => {
    const body =
      /create type public\.rider_doc_kind as enum\s*\(([^)]*)\)/.exec(
        sqlOf("_rider_documents.sql"),
      )?.[1] ?? "";
    expect([...body.matchAll(/'([a-z_]+)'/g)].map((m) => m[1])).toEqual([...RIDER_DOC_KINDS]);
  });
  it("licence needs an expiry date; selfie does not", () => {
    expect(
      riderDocumentInput.safeParse({ kind: "driving_licence", fileName: "licence.jpg" }).success,
    ).toBe(false);
    expect(
      riderDocumentInput.safeParse({
        kind: "driving_licence",
        fileName: "licence.jpg",
        expiresOn: "2028-05-31",
        numberLast4: "ab12",
      }).data?.numberLast4,
    ).toBe("AB12");
    expect(riderDocumentInput.safeParse({ kind: "selfie", fileName: "me.jpg" }).success).toBe(true);
  });
  it("file names stay inside the rider's folder rule", () => {
    expect(
      riderDocumentInput.safeParse({ kind: "selfie", fileName: "../other/me.jpg" }).success,
    ).toBe(false);
  });
});

describe("home pickup request", () => {
  const ok = {
    pickupAddress: "Shop 4, Blue Area",
    pickupLat: 33.71,
    pickupLng: 73.06,
    dropAddress: "House 9, Saddar",
    dropCityId: CITY,
    weightGrams: 900,
    pricingMode: "OFFICIAL",
  };
  it("official price needs no offer", () => {
    expect(pickupRequestInput.safeParse(ok).success).toBe(true);
  });
  it("own offer needs a price above zero", () => {
    expect(pickupRequestInput.safeParse({ ...ok, pricingMode: "CUSTOMER_OFFER" }).success).toBe(
      false,
    );
    expect(
      pickupRequestInput.safeParse({ ...ok, pricingMode: "CUSTOMER_OFFER", offeredPriceMinor: 350 })
        .success,
    ).toBe(true);
  });
  it("rejects impossible coordinates", () => {
    expect(pickupRequestInput.safeParse({ ...ok, pickupLat: 120 }).success).toBe(false);
  });
});

describe("seller KYC inputs (T-052)", () => {
  it("cleans a CNIC to 13 digits and refuses short ones", async () => {
    const { cnicInput } = await import("../src/index.js");
    expect(cnicInput.parse("35202-1234567-1")).toBe("3520212345671");
    expect(cnicInput.safeParse("12345-1234567").success).toBe(false);
  });

  it("normalises the shop phone and needs a full address", async () => {
    const { sellerProfileInput } = await import("../src/index.js");
    const ok = sellerProfileInput.parse({
      businessName: " Ahmed Store ",
      cityId: "8f1c2b8e-1d4a-4b9e-9b1a-2f6f3c4d5e6f",
      pickupAddress: "Shop 4, Blue Area, Islamabad",
      phone: "0300 1234567",
    });
    expect(ok.phone).toBe("+923001234567");
    expect(ok.businessName).toBe("Ahmed Store");
    expect(sellerProfileInput.safeParse({ ...ok, pickupAddress: "Blue Area" }).success).toBe(false);
  });

  it("checks IBAN for bank and Raast, wallet number for JazzCash and Easypaisa", async () => {
    const { payoutAccountInput } = await import("../src/index.js");
    const base = { title: "Ahmed Store" };
    expect(
      payoutAccountInput.safeParse({
        ...base,
        method: "raast",
        number: "PK36 TEST 0000 0011 2345 6702",
      }).success,
    ).toBe(true);
    expect(
      payoutAccountInput.safeParse({ ...base, method: "bank_transfer", number: "PK00" }).success,
    ).toBe(false);
    expect(
      payoutAccountInput.safeParse({ ...base, method: "jazzcash", number: "0300-1234567" }).success,
    ).toBe(true);
    expect(
      payoutAccountInput.safeParse({ ...base, method: "easypaisa", number: "PK36TEST" }).success,
    ).toBe(false);
  });

  it("allows JPG and PNG photos up to 5 MB only", async () => {
    const { kycFileInput, KYC_FILE_MAX_BYTES } = await import("../src/index.js");
    expect(kycFileInput.safeParse({ type: "image/jpeg", size: 1000 }).success).toBe(true);
    expect(kycFileInput.safeParse({ type: "image/gif", size: 1000 }).success).toBe(false);
    expect(kycFileInput.safeParse({ type: "application/pdf", size: 1000 }).success).toBe(false);
    expect(
      kycFileInput.safeParse({ type: "image/png", size: KYC_FILE_MAX_BYTES + 1 }).success,
    ).toBe(false);
  });
});
