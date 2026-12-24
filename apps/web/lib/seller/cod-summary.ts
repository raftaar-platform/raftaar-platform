/** Seller COD and payouts view (T-109). Reads my_cod_summary() defensively. Pure, tested. */
export const STAGES = ["waiting_cash", "disputed", "ready", "in_payout", "paid"] as const;
export type CodStage = (typeof STAGES)[number];

export interface CodParcel {
  readonly awb: string;
  readonly returned: boolean;
  readonly codMinor: number;
  readonly netMinor: number;
  readonly deliveredAt: string | null;
  readonly stage: CodStage;
}

export interface CodPayout {
  readonly id: string;
  readonly amountMinor: number;
  readonly status: "DRAFT" | "APPROVED" | "PAID" | "CANCELLED";
  readonly createdAt: string;
  readonly dueBy: string | null;
  readonly paidAt: string | null;
  readonly bankTxn: string | null;
  readonly parcels: number;
}

export interface CodSummary {
  readonly owedMinor: number;
  readonly readyMinor: number;
  readonly inPayoutMinor: number;
  readonly paidMinor: number;
  readonly paused: boolean;
  readonly parcels: readonly CodParcel[];
  readonly payouts: readonly CodPayout[];
}

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const strOrNull = (v: unknown) => (typeof v === "string" && v ? v : null);
const PAYOUT_STATUS = ["DRAFT", "APPROVED", "PAID", "CANCELLED"] as const;

export function parseCodSummary(v: unknown): CodSummary {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const arr = (x: unknown) => (Array.isArray(x) ? (x as Record<string, unknown>[]) : []);
  return {
    owedMinor: num(o.owed_minor),
    readyMinor: num(o.ready_minor),
    inPayoutMinor: num(o.in_payout_minor),
    paidMinor: num(o.paid_minor),
    paused: o.payout_paused === true,
    parcels: arr(o.parcels).flatMap((p) =>
      typeof p.awb === "string" && (STAGES as readonly unknown[]).includes(p.stage)
        ? [
            {
              awb: p.awb,
              returned: p.state === "RTO_DELIVERED",
              codMinor: num(p.cod_minor),
              netMinor: num(p.net_minor),
              deliveredAt: strOrNull(p.delivered_at),
              stage: p.stage as CodStage,
            },
          ]
        : [],
    ),
    payouts: arr(o.payouts).flatMap((p) =>
      typeof p.id === "string" && (PAYOUT_STATUS as readonly unknown[]).includes(p.status)
        ? [
            {
              id: p.id,
              amountMinor: num(p.amount_minor),
              status: p.status as CodPayout["status"],
              createdAt: strOrNull(p.created_at) ?? "",
              dueBy: strOrNull(p.due_by),
              paidAt: strOrNull(p.paid_at),
              bankTxn: strOrNull(p.bank_transaction_id),
              parcels: num(p.parcels),
            },
          ]
        : [],
    ),
  };
}

/** Negative amounts (what the seller owes) shown with a minus sign, never hidden. */
export const signedRs = (minor: number, rs: (m: number) => string) =>
  minor < 0 ? `−${rs(-minor)}` : rs(minor);

/** dd Mon, Pakistan time. */
export const shortDate = (iso: string | null, lang: "en" | "ur") =>
  iso
    ? new Intl.DateTimeFormat(lang === "ur" ? "ur-PK" : "en-GB", {
        day: "numeric",
        month: "short",
        timeZone: "Asia/Karachi",
      }).format(new Date(iso))
    : "—";
