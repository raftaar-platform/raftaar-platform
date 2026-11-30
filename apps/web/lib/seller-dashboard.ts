import type { ParcelState } from "@raftaar/domain";

/** Everything the seller home screen shows; built from real data or from sample data. */
export interface SellerDashboardData {
  readonly shopName: string;
  readonly openComplaints: number;
  readonly inTransit: number;
  readonly outForDelivery: number;
  readonly deliveredThisWeek: number;
  readonly returnedThisWeek: number;
  /** COD collected minus every charge, not yet in a payout (minor units). */
  readonly toBePaidMinor: number;
  readonly nextPayout: {
    readonly amountMinor: number;
    readonly dueBy: string;
    readonly accountLast4: string | null;
  } | null;
  readonly lastPaid: { readonly amountMinor: number; readonly paidAt: string } | null;
  readonly recent: readonly {
    readonly awb: string;
    readonly buyer: string;
    readonly city: string;
    readonly state: ParcelState;
    readonly codMinor: number;
  }[];
}

export const IN_TRANSIT_STATES: readonly ParcelState[] = [
  "PICKED",
  "IN_HUB",
  "IN_TRANSIT",
  "DEST_HUB",
  "OUT_FOR_DELIVERY",
  "ATTEMPT_FAILED",
];

/** Rupees for display: whole rupees with thousands separators. */
export function rs(minor: number): string {
  return `Rs ${Math.round(minor / 100).toLocaleString("en-PK")}`;
}

/** Obviously fake sample (CLAUDE.md), used by the design gallery only. */
export const SAMPLE_DASHBOARD: SellerDashboardData = {
  shopName: "Sample Shop",
  openComplaints: 1,
  inTransit: 42,
  outForDelivery: 8,
  deliveredThisWeek: 128,
  returnedThisWeek: 6,
  toBePaidMinor: 18_382_000,
  nextPayout: { amountMinor: 18_382_000, dueBy: "2026-12-01T12:00:00Z", accountLast4: "0000" },
  lastPaid: { amountMinor: 21_230_000, paidAt: "2026-11-28T10:00:00Z" },
  recent: [
    {
      awb: "REPK0000000018",
      buyer: "Ahmed",
      city: "Rawalpindi",
      state: "OUT_FOR_DELIVERY",
      codMinor: 350_000,
    },
    {
      awb: "REPK0000000026",
      buyer: "Sana",
      city: "Peshawar",
      state: "IN_TRANSIT",
      codMinor: 185_000,
    },
    {
      awb: "REPK0000000034",
      buyer: "Bilal",
      city: "Islamabad",
      state: "DELIVERED",
      codMinor: 620_000,
    },
    {
      awb: "REPK0000000042",
      buyer: "Hina",
      city: "Multan",
      state: "ATTEMPT_FAILED",
      codMinor: 240_000,
    },
  ],
};

export const EMPTY_DASHBOARD: SellerDashboardData = {
  shopName: "",
  openComplaints: 0,
  inTransit: 0,
  outForDelivery: 0,
  deliveredThisWeek: 0,
  returnedThisWeek: 0,
  toBePaidMinor: 0,
  nextPayout: null,
  lastPaid: null,
  recent: [],
};
