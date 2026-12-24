/** One day of cash at a node (T-143 step 6, FL-27, FL-32). Parsing and EN/UR text only. */
type Row = Record<string, unknown>;
const obj = (v: unknown): Row => (v && typeof v === "object" ? (v as Row) : {});
const num = (v: unknown) => Number(v) || 0;

export interface DayReport {
  readonly day: string;
  readonly node: { code: string; name: string; partner: boolean };
  readonly byKind: { kind: string; inMinor: number; outMinor: number }[];
  readonly receipts: {
    count: number;
    cashMinor: number;
    otherMinor: number;
    ledgerCashMinor: number;
    match: boolean;
  };
  readonly counterCod: { parcels: number; codMinor: number };
  readonly riderDeposits: { count: number; amountMinor: number };
  readonly bankDeposits: { count: number; amountMinor: number };
  readonly close: {
    expectedMinor: number;
    countedMinor: number;
    differenceMinor: number;
    status: string;
  } | null;
  readonly commission: { parcels: number; amountMinor: number };
  readonly cashNowMinor: number;
}

export function parseDayReport(v: unknown): DayReport | null {
  const r = obj(v);
  if (typeof r.day !== "string") return null;
  const n = obj(r.node);
  const rc = obj(r.receipts);
  const c = r.close ? obj(r.close) : null;
  return {
    day: r.day,
    node: { code: String(n.code ?? ""), name: String(n.name ?? ""), partner: n.partner === true },
    byKind: (Array.isArray(r.cash_by_kind) ? r.cash_by_kind : []).map((k: unknown) => {
      const x = obj(k);
      return { kind: String(x.kind ?? ""), inMinor: num(x.in_minor), outMinor: num(x.out_minor) };
    }),
    receipts: {
      count: num(rc.count),
      cashMinor: num(rc.cash_minor),
      otherMinor: num(rc.other_minor),
      ledgerCashMinor: num(rc.ledger_cash_minor),
      match: rc.match === true,
    },
    counterCod: {
      parcels: num(obj(r.counter_cod).parcels),
      codMinor: num(obj(r.counter_cod).cod_minor),
    },
    riderDeposits: {
      count: num(obj(r.rider_deposits).count),
      amountMinor: num(obj(r.rider_deposits).amount_minor),
    },
    bankDeposits: {
      count: num(obj(r.bank_deposits).count),
      amountMinor: num(obj(r.bank_deposits).amount_minor),
    },
    close: c
      ? {
          expectedMinor: num(c.expected_minor),
          countedMinor: num(c.counted_minor),
          differenceMinor: num(c.difference_minor),
          status: String(c.status ?? ""),
        }
      : null,
    commission: {
      parcels: num(obj(r.commission).parcels),
      amountMinor: num(obj(r.commission).amount_minor),
    },
    cashNowMinor: num(r.cash_now_minor),
  };
}

/** A date the report can be asked for: YYYY-MM-DD within the last 400 days and not in the future. */
export function reportDay(v: unknown, today: string): string {
  const s = typeof v === "string" ? v : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s)) || s > today) return today;
  const diff = (Date.parse(today) - Date.parse(s)) / 86_400_000;
  return diff > 400 ? today : s;
}

export const DAY_TEXT = {
  en: {
    title: "Day cash report",
    day: "Day",
    show: "Show",
    receipts: "Counter receipts",
    count: "receipts",
    cash: "Cash",
    other: "Card / wallet",
    ledger: "Cash in the books for these receipts",
    match: "Receipts match the books",
    noMatch: "Receipts do not match the books: tell finance",
    cod: "COD handed over at the counter",
    riders: "Cash received from riders",
    bank: "Deposited in the bank",
    close: "Day close",
    noClose: "Not closed yet",
    expected: "Expected",
    counted: "Counted",
    diff: "Difference",
    commission: "Commission earned (partner)",
    byKind: "All cash in and out",
    in: "In",
    out: "Out",
    now: "Cash held now",
    back: "Back to cash desk",
  },
  ur: {
    title: "دن کی کیش رپورٹ",
    day: "دن",
    show: "دکھائیں",
    receipts: "کاؤنٹر رسیدیں",
    count: "رسیدیں",
    cash: "نقد",
    other: "کارڈ / والیٹ",
    ledger: "ان رسیدوں کا کھاتوں میں درج نقد",
    match: "رسیدیں کھاتوں سے ملتی ہیں",
    noMatch: "رسیدیں کھاتوں سے نہیں ملتیں: فنانس کو بتائیں",
    cod: "کاؤنٹر پر حوالے کیے گئے پارسلوں کی COD",
    riders: "رائیڈرز سے وصول نقد",
    bank: "بینک میں جمع",
    close: "دن کا اختتام",
    noClose: "ابھی بند نہیں ہوا",
    expected: "متوقع",
    counted: "گنا گیا",
    diff: "فرق",
    commission: "کمائی گئی کمیشن (پارٹنر)",
    byKind: "تمام نقد آمد و خرچ",
    in: "آمد",
    out: "خرچ",
    now: "اس وقت موجود نقد",
    back: "کیش ڈیسک پر واپس",
  },
} as const;
