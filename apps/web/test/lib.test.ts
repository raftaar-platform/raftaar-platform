import { formatAwb, PARCEL_STATES } from "@raftaar/domain";
import { describe, expect, it } from "vitest";
import { checkAwb, normalizeAwbInput } from "../lib/shared/awb-input";
import { STATUS } from "../lib/shared/status";

describe("tracking box", () => {
  it("keeps only letters and digits, upper case, 14 at most", () => {
    expect(normalizeAwbInput(" repk-0000 000018 ")).toBe("REPK0000000018");
    expect(normalizeAwbInput("REPK00000000189999")).toHaveLength(14);
    expect(normalizeAwbInput("<script>")).toBe("SCRIPT");
  });

  it("accepts a real tracking number and explains the rest", () => {
    expect(checkAwb(formatAwb("PK", 1))).toEqual({ ok: true, awb: "REPK0000000018" });
    expect(checkAwb("")).toEqual({ ok: false, reason: "empty" });
    expect(checkAwb("REPK123")).toEqual({ ok: false, reason: "short" });
    expect(checkAwb("REPK0000000019")).toEqual({ ok: false, reason: "invalid" });
  });
});

describe("parcel status words", () => {
  it("every parcel state has English and Urdu words", () => {
    for (const s of PARCEL_STATES) {
      expect(STATUS[s].en.length, s).toBeGreaterThan(2);
      expect(STATUS[s].ur.length, s).toBeGreaterThan(2);
    }
  });
});

describe("seller menu (T-094)", () => {
  it("has one section per menu label, in order, and every item links", async () => {
    const { SELLER_SECTIONS, sectionHref, isSellerSection } =
      await import("../lib/seller/seller-sections");
    const { SELLER_TEXT } = await import("../lib/seller/seller-text");
    expect(SELLER_SECTIONS.length).toBe(SELLER_TEXT.en.nav.length);
    expect(SELLER_SECTIONS.length).toBe(SELLER_TEXT.ur.nav.length);
    expect(sectionHref("", "ur")).toBe("/seller?lang=ur");
    expect(sectionHref("payouts", "en")).toBe("/seller/payouts?lang=en");
    expect(isSellerSection("complaints")).toBe(true);
    expect(isSellerSection("")).toBe(false);
    expect(isSellerSection("admin")).toBe(false);
  });

  it("has Urdu and English text for every unbuilt section", async () => {
    const { SELLER_SECTIONS, SECTION_TEXT } = await import("../lib/seller/seller-sections");
    for (const s of SELLER_SECTIONS.filter((x) => x !== "")) {
      expect(SECTION_TEXT.en[s].title.length).toBeGreaterThan(2);
      expect(SECTION_TEXT.ur[s].body.length).toBeGreaterThan(10);
    }
  });
});

describe("login text (T-094)", () => {
  it("covers sign-in, sign-up and the no-account error in both languages", async () => {
    const { LOGIN_TEXT, isLoginError } = await import("../lib/staff/login-text");
    for (const l of ["en", "ur"] as const) {
      expect(LOGIN_TEXT[l].tabSignup.length).toBeGreaterThan(3);
      expect(LOGIN_TEXT[l].errors.noaccount.length).toBeGreaterThan(10);
    }
    expect(isLoginError("noaccount")).toBe(true);
    expect(isLoginError("name")).toBe(true);
  });
});

describe("public contact (T-094)", () => {
  it("builds a mail link with an encoded subject", async () => {
    const { mailto, CONTACT } = await import("../lib/public/contact");
    expect(mailto("Hub / outlet")).toBe(`mailto:${CONTACT.email}?subject=Hub%20%2F%20outlet`);
    expect(CONTACT.email.endsWith("@raftaarexpress.pk")).toBe(true);
  });
});

describe("public phone (T-094)", () => {
  it("is in international format so call and WhatsApp links work", async () => {
    const { CONTACT, whatsapp } = await import("../lib/public/contact");
    expect(CONTACT.phone).toMatch(/^\+92\d{10}$/);
    expect(whatsapp("Hi")).toBe("https://wa.me/923176468573?text=Hi");
  });
});

describe("team and social (T-097)", () => {
  it("lists five official social pages over https, without tracking parameters", async () => {
    const { SOCIAL } = await import("../lib/public/contact");
    expect(SOCIAL.map((s) => s.name)).toEqual([
      "Facebook",
      "Instagram",
      "LinkedIn",
      "YouTube",
      "TikTok",
    ]);
    for (const s of SOCIAL) {
      expect(s.href.startsWith("https://")).toBe(true);
      expect(s.href).not.toMatch(/[?&](utm_|si=|cnvx=|_r=|_t=)/);
    }
  });

  it("shows the founder as Founder & Chairman and initials when a photo is missing", async () => {
    const { TEAM, initials } = await import("../lib/public/contact");
    expect(TEAM[0]?.role).toBe("Founder & Chairman");
    expect(TEAM.some((m) => m.role.toLowerCase().includes("ceo"))).toBe(false);
    expect(initials("Syed Wajahat Ali")).toBe("SW");
  });
});

describe("seller sign-up screen (T-052)", () => {
  it("has the same keys in Urdu and English", async () => {
    const { ONBOARDING_TEXT } = await import("../lib/seller/onboarding-text");
    const keys = (o: object): string[] =>
      Object.entries(o).flatMap(([k, v]) =>
        typeof v === "object" && v !== null ? keys(v).map((x) => `${k}.${x}`) : [k],
      );
    expect(keys(ONBOARDING_TEXT.ur).sort()).toEqual(keys(ONBOARDING_TEXT.en).sort());
  });

  it("counts steps as done only when everything in them is there", async () => {
    const { stepsDone, canEdit, localPhone } = await import("../lib/seller/onboarding-data");
    const base = {
      sellerId: "s1",
      applicationRef: "RXS-000001",
      businessName: "Ahmed Store",
      cityId: "c1",
      pickupAddress: "Shop 4, Blue Area",
      phone: "03001234567",
      kycStatus: "draft" as const,
      note: null,
      cnicLast4: "5671",
      docs: { cnic_front: true, cnic_back: false },
      payout: null,
      ntn: "",
      strn: "",
      cities: [],
    };
    expect(stepsDone(base)).toEqual([true, false, false, false]);
    expect(stepsDone({ ...base, ntn: "1234567-8", strn: "3277876123456" })[3]).toBe(true);
    expect(stepsDone({ ...base, docs: { cnic_front: true, cnic_back: true } })[1]).toBe(true);
    expect(canEdit(base)).toBe(true);
    expect(canEdit({ ...base, kycStatus: "submitted" })).toBe(false);
    expect(canEdit({ ...base, kycStatus: "changes_requested" })).toBe(true);
    expect(localPhone("+923001234567")).toBe("03001234567");
    expect(localPhone(null)).toBe("");
  });
});
