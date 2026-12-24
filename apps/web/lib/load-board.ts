/** Truck and van load board (T-306, FL-31, ADR 0035). Pure helpers and EN/UR text. */

export const isBoardToken = (t: unknown): t is string =>
  typeof t === "string" && /^[A-Za-z0-9_=-]{20,64}$/.test(t);

/** Whole rupees typed by a person → paisa, or null when not a sensible amount. */
export function rupeesToMinor(raw: string): number | null {
  const s = raw.replace(/[,\s]/g, "");
  if (!/^\d{1,7}$/.test(s)) return null;
  const n = Number(s);
  return n >= 1 ? n * 100 : null;
}

export const minorToRupees = (m: number): string =>
  `Rs ${Math.round(m / 100).toLocaleString("en-PK")}`;

export type BidResult =
  "ok" | "invalid" | "suspended" | "closed" | "deadline" | "no_contract" | "price" | "eta";
const BID_RESULTS: readonly BidResult[] = [
  "ok",
  "invalid",
  "suspended",
  "closed",
  "deadline",
  "no_contract",
  "price",
  "eta",
];
export const parseBidResult = (v: unknown): BidResult =>
  BID_RESULTS.includes(v as BidResult) ? (v as BidResult) : "invalid";

export interface BoardLoad {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly crates: number;
  readonly pickupAfter: string;
  readonly arriveBy: string;
  readonly bidDeadline: string;
  readonly ceilingMinor: number;
  readonly myBid: { priceMinor: number; arriveEta: string; status: string } | null;
}

export interface BoardView {
  readonly operator: string;
  readonly suspendedUntil: string | null;
  readonly loads: readonly BoardLoad[];
}

const str = (x: unknown) => (typeof x === "string" ? x : "");
const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : 0);

export function parseBoardView(v: unknown): BoardView | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (o.result !== "ok" || typeof o.operator !== "string") return null;
  const loads = Array.isArray(o.loads) ? o.loads : [];
  return {
    operator: o.operator,
    suspendedUntil: typeof o.suspended_until === "string" ? o.suspended_until : null,
    loads: loads
      .filter((l): l is Record<string, unknown> => Boolean(l) && typeof l === "object")
      .map((l) => {
        const b =
          l.my_bid && typeof l.my_bid === "object" ? (l.my_bid as Record<string, unknown>) : null;
        return {
          id: str(l.id),
          from: str(l.from),
          to: str(l.to),
          crates: num(l.crates),
          pickupAfter: str(l.pickup_after),
          arriveBy: str(l.arrive_by),
          bidDeadline: str(l.bid_deadline),
          ceilingMinor: num(l.ceiling_minor),
          myBid: b
            ? {
                priceMinor: num(b.price_minor),
                arriveEta: str(b.arrive_eta),
                status: str(b.status),
              }
            : null,
        };
      })
      .filter((l) => l.id !== ""),
  };
}

/** Pakistan time for a carrier reading on a phone. */
export const pkTime = (iso: string): string => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-GB", {
    timeZone: "Asia/Karachi",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
};

/** A datetime-local value typed in Pakistan time → ISO string, or null. */
export function pkLocalToIso(v: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) return null;
  const d = new Date(`${v}:00+05:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export const BOARD_TEXT = {
  ur: {
    title: "رفتار لوڈ بورڈ",
    hello: (n: string) => `السلام علیکم، ${n}`,
    intro:
      "یہ رفتار کے لوڈ ہیں۔ اپنا کرایہ اور پہنچنے کا وقت لکھیں۔ سب سے کم کرایہ جیتے گا؛ برابر ہو تو جلد پہنچنے والا۔",
    notFound: "یہ لنک درست نہیں یا بند ہو چکا ہے۔ رفتار سے رابطہ کریں۔",
    suspended: (d: string) => `دو بار نہ آنے کی وجہ سے آپ ${d} تک بولی نہیں لگا سکتے۔`,
    none: "ابھی کوئی لوڈ نہیں۔ بعد میں دوبارہ دیکھیں۔",
    route: "راستہ",
    crates: "کریٹ",
    pickup: "اٹھانے کا وقت (اس کے بعد)",
    arriveBy: "پہنچانا ہے (تک)",
    deadline: "بولی کی آخری مہلت",
    ceiling: "زیادہ سے زیادہ کرایہ",
    price: "آپ کا کرایہ (روپے)",
    eta: "آپ کب پہنچائیں گے",
    bid: "بولی لگائیں",
    update: "بولی بدلیں",
    yourBid: "آپ کی بولی",
    status: {
      SUBMITTED: "جمع ہے",
      ACCEPTED: "آپ جیت گئے — ہب پر وقت پر پہنچیں",
      LOST: "اس بار نہیں",
    } as Record<string, string>,
    saved: "بولی جمع ہو گئی۔",
    rules:
      "صرف رفتار کا سامان۔ ادائیگی بینک یا والٹ میں، قانون کے مطابق ٹیکس کٹوتی کے ساتھ۔ نہ آنے پر دو بار کے بعد 30 دن کی پابندی۔",
    errors: {
      invalid: "یہ لنک درست نہیں۔",
      suspended: "آپ ابھی بولی نہیں لگا سکتے۔",
      closed: "یہ لوڈ بند ہو چکا ہے۔",
      deadline: "بولی کا وقت ختم ہو گیا۔",
      no_contract: "اس راستے پر آپ کا معاہدہ نہیں۔ رفتار سے رابطہ کریں۔",
      price: "کرایہ زیادہ سے زیادہ حد کے اندر لکھیں۔",
      eta: "پہنچنے کا وقت اٹھانے کے بعد اور آخری حد سے پہلے ہو۔",
    } as Record<string, string>,
  },
  en: {
    title: "Raftaar load board",
    hello: (n: string) => `Hello, ${n}`,
    intro:
      "These are Raftaar loads. Enter your fare and arrival time. The lowest fare wins; on a tie, the earlier arrival.",
    notFound: "This link is not valid or has been closed. Please contact Raftaar.",
    suspended: (d: string) => `After two no-shows you cannot bid until ${d}.`,
    none: "No loads right now. Check again later.",
    route: "Route",
    crates: "Crates",
    pickup: "Pick up after",
    arriveBy: "Deliver by",
    deadline: "Bids close",
    ceiling: "Highest fare",
    price: "Your fare (Rs)",
    eta: "When you will arrive",
    bid: "Place bid",
    update: "Change bid",
    yourBid: "Your bid",
    status: {
      SUBMITTED: "Submitted",
      ACCEPTED: "You won — reach the hub on time",
      LOST: "Not this time",
    } as Record<string, string>,
    saved: "Bid saved.",
    rules:
      "Raftaar goods only. Paid to a bank account or wallet, with tax withheld as the law requires. Two no-shows mean 30 days without bidding.",
    errors: {
      invalid: "This link is not valid.",
      suspended: "You cannot bid right now.",
      closed: "This load is closed.",
      deadline: "Bidding has closed.",
      no_contract: "You have no contract on this route. Please contact Raftaar.",
      price: "Enter a fare within the highest fare.",
      eta: "Arrival must be after pick-up and before the deliver-by time.",
    } as Record<string, string>,
  },
} as const;
