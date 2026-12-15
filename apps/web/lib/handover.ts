/** Conductor handover link (T-133, FL-12, ADR 0022). Pure helpers and EN/UR text. */
import { driverPhone } from "./manifests";

export const isHandoverToken = (t: unknown): t is string =>
  typeof t === "string" && /^[A-Za-z0-9_=-]{20,64}$/.test(t);

export type ConfirmResult =
  "ok" | "wrong_code" | "expired" | "locked" | "done" | "name" | "phone" | "not_found";
const RESULTS: readonly ConfirmResult[] = [
  "ok",
  "wrong_code",
  "expired",
  "locked",
  "done",
  "name",
  "phone",
  "not_found",
];
export const parseConfirm = (v: unknown): ConfirmResult =>
  RESULTS.includes(v as ConfirmResult) ? (v as ConfirmResult) : "not_found";

export interface PartnerView {
  readonly manifest: string;
  readonly from: string;
  readonly to: string;
  readonly vehicle: string;
  readonly status: string;
  readonly expired: boolean;
  readonly lockedOut: boolean;
  readonly confirmedAt: string | null;
  readonly conductor: string | null;
  readonly crates: readonly { code: string; seal: string }[];
}

export function parsePartnerView(v: unknown): PartnerView | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (typeof o.manifest !== "string") return null;
  const s = (x: unknown) => (typeof x === "string" ? x : "");
  return {
    manifest: o.manifest,
    from: s(o.from),
    to: s(o.to),
    vehicle: s(o.vehicle),
    status: s(o.status),
    expired: o.expired === true,
    lockedOut: o.locked_out === true,
    confirmedAt: typeof o.confirmed_at === "string" ? o.confirmed_at : null,
    conductor: typeof o.conductor === "string" ? o.conductor : null,
    crates: Array.isArray(o.crates)
      ? o.crates
          .filter((c): c is Record<string, unknown> => Boolean(c) && typeof c === "object")
          .map((c) => ({ code: s(c.code), seal: s(c.seal) }))
      : [],
  };
}

/** Conductor phone is optional; returns null for blank, false for invalid. */
export const conductorPhone = (raw: string): string | null | false => driverPhone(raw);

/** WhatsApp share text: carries the link only. The code is told in person, never sent with it. */
export function shareText(url: string, manifest: string): string {
  return `Raftaar Express manifest ${manifest}: please open this link and confirm the handover with the code our staff tell you.\n${url}`;
}

export const HANDOVER_TEXT = {
  en: {
    title: "Manifest handover",
    lead: "Check the crates and seals, then confirm with the code the Raftaar staff tell you.",
    route: "Route",
    vehicle: "Vehicle",
    crates: "Crates",
    seal: "Seal",
    name: "Your name",
    phone: "Your phone (optional)",
    code: "6-digit code from Raftaar staff",
    confirm: "Confirm handover",
    done: (who: string) => `Handover confirmed by ${who}. Thank you.`,
    expired: "This link has expired. Ask the Raftaar staff for a new one.",
    locked: "Too many wrong codes. Ask the Raftaar staff for a new link.",
    notFound: "This link is not valid.",
    errors: {
      wrong_code: "Wrong code. Check with the Raftaar staff.",
      name: "Please write your name.",
      phone: "Phone like 03001234567, or leave it blank.",
      not_found: "This link is not valid.",
      expired: "This link has expired.",
      locked: "Too many wrong codes.",
    } as Partial<Record<ConfirmResult, string>>,
  },
  ur: {
    title: "مینی فیسٹ کی حوالگی",
    lead: "کریٹ اور سیل چیک کریں، پھر رفتار کے عملے کا بتایا ہوا کوڈ لکھ کر تصدیق کریں۔",
    route: "روٹ",
    vehicle: "گاڑی",
    crates: "کریٹ",
    seal: "سیل",
    name: "آپ کا نام",
    phone: "آپ کا فون (اختیاری)",
    code: "رفتار عملے کا 6 ہندسوں کا کوڈ",
    confirm: "حوالگی کی تصدیق کریں",
    done: (who: string) => `${who} نے حوالگی کی تصدیق کر دی۔ شکریہ۔`,
    expired: "یہ لنک ختم ہو چکا۔ رفتار عملے سے نیا لنک لیں۔",
    locked: "بہت زیادہ غلط کوڈ۔ رفتار عملے سے نیا لنک لیں۔",
    notFound: "یہ لنک درست نہیں۔",
    errors: {
      wrong_code: "کوڈ غلط ہے۔ رفتار عملے سے دوبارہ پوچھیں۔",
      name: "اپنا نام لکھیں۔",
      phone: "فون اس طرح 03001234567، یا خالی چھوڑ دیں۔",
      not_found: "یہ لنک درست نہیں۔",
      expired: "یہ لنک ختم ہو چکا۔",
      locked: "بہت زیادہ غلط کوڈ۔",
    } as Partial<Record<ConfirmResult, string>>,
  },
} as const;
