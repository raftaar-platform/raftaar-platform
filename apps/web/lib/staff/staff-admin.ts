/** Admin staff list (T-053). Pure helpers; the database enforces every rule. */
import { UUID } from "../shared/format";

export interface StaffRole {
  readonly id: string;
  readonly role: string;
  readonly node: string | null;
}
export interface StaffDevice {
  readonly id: string;
  readonly label: string;
  readonly lastSeen: string;
}
export interface StaffMember {
  readonly id: string;
  readonly name: string;
  readonly email: string | null;
  readonly lastSignIn: string | null;
  readonly has2fa: boolean;
  readonly roles: readonly StaffRole[];
  readonly devices: readonly StaffDevice[];
  readonly deviceLimit: number;
}

const s = (v: unknown) => (typeof v === "string" ? v : "");

export function parseStaffList(raw: unknown): StaffMember[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((x): StaffMember[] => {
    const o = (x ?? {}) as Record<string, unknown>;
    if (!UUID.test(s(o.id)) || !s(o.name)) return [];
    const roles = (Array.isArray(o.roles) ? o.roles : []).flatMap((r): StaffRole[] => {
      const ro = (r ?? {}) as Record<string, unknown>;
      return UUID.test(s(ro.id)) && s(ro.role)
        ? [{ id: s(ro.id), role: s(ro.role), node: s(ro.node) || null }]
        : [];
    });
    const devices = (Array.isArray(o.devices) ? o.devices : []).flatMap((d): StaffDevice[] => {
      const dv = (d ?? {}) as Record<string, unknown>;
      return UUID.test(s(dv.id))
        ? [{ id: s(dv.id), label: s(dv.label) || "Device", lastSeen: s(dv.last_seen) }]
        : [];
    });
    const limit = Number(o.device_limit);
    return [
      {
        id: s(o.id),
        name: s(o.name),
        email: s(o.email) || null,
        lastSignIn: s(o.last_sign_in) || null,
        has2fa: o.has_2fa === true,
        roles,
        devices,
        deviceLimit: Number.isInteger(limit) && limit > 0 ? limit : 1,
      },
    ];
  });
}

/** Roles that must have two-step sign-in (ADR 0011). */
export const needs2fa = (m: StaffMember) =>
  m.roles.some((r) => ["super_admin", "admin", "finance"].includes(r.role));

export const ROLE_LABEL: Record<string, string> = {
  super_admin: "Super admin",
  admin: "Admin",
  finance: "Finance",
  hub_manager: "Hub manager",
  hub_staff: "Hub staff",
  counter_agent: "Counter agent",
  rider: "Rider",
  community_carrier: "Community carrier",
  walker: "Walking courier",
};

export type StaffActionError =
  "super_only" | "self" | "last_super" | "reason" | "not_found" | "failed";

export function staffErrorFrom(message: string | null | undefined): StaffActionError {
  const m = message ?? "";
  if (m.includes("SUPER_ADMIN_ONLY")) return "super_only";
  if (m.includes("NOT_ON_YOURSELF")) return "self";
  if (m.includes("LAST_SUPER_ADMIN")) return "last_super";
  if (m.includes("REASON_REQUIRED")) return "reason";
  if (m.includes("NOT_FOUND")) return "not_found";
  return "failed";
}

export const STAFF_MESSAGES: Record<
  StaffActionError | "role" | "device" | "twofa" | "deactivated",
  string
> = {
  role: "Role removed.",
  device: "Device switched off. That browser or phone can no longer open staff pages.",
  twofa:
    "Two-step sign-in reset and the person signed out. They set up a new authenticator at their next sign-in.",
  deactivated:
    "Staff access removed: all staff roles and devices switched off, and signed out everywhere.",
  super_only: "Only a super admin (signed in with two-step) can do this.",
  self: "You cannot do this to your own account.",
  last_super: "This would leave no super admin. Add another super admin first.",
  reason: "Write a reason (3 to 300 characters).",
  not_found: "Not found. Refresh the page.",
  failed: "Could not save. Refresh and try again.",
};
