/** Shapes and helpers for the admin home page (T-100). */

export interface AdminOverview {
  readonly kyc_waiting: number;
  readonly kyc_overdue: number;
  readonly payout_changes: number;
  readonly sellers_approved: number;
  readonly sellers_total: number;
  readonly invites_open: number;
}

const KEYS = [
  "kyc_waiting",
  "kyc_overdue",
  "payout_changes",
  "sellers_approved",
  "sellers_total",
  "invites_open",
] as const;

/** Reads the admin_overview() result; a missing or bad number shows as 0. */
export function parseOverview(v: unknown): AdminOverview {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const num = (k: string) => {
    const n = Number(o[k]);
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
  };
  return Object.fromEntries(KEYS.map((k) => [k, num(k)])) as unknown as AdminOverview;
}

/** Short labels fit a phone-width select; `hint` explains each role under the form. */
export const INVITABLE_ROLES = [
  { value: "admin", label: "Admin", hint: "reviews sellers and runs operations" },
  { value: "finance", label: "Finance", hint: "payouts, COD and reports" },
  { value: "super_admin", label: "Super admin", hint: "everything, including inviting staff" },
] as const;

export type InvitableRole = (typeof INVITABLE_ROLES)[number]["value"];

export const isInvitableRole = (v: unknown): v is InvitableRole =>
  INVITABLE_ROLES.some((r) => r.value === v);
