import { describe, expect, it } from "vitest";
import { isInvitableRole, parseOverview } from "../lib/admin/admin-data";

describe("admin home", () => {
  it("reads the overview and shows bad values as zero", () => {
    const o = parseOverview({
      kyc_waiting: 3,
      kyc_overdue: "1",
      sellers_total: -2,
      invites_open: null,
    });
    expect(o).toEqual({
      kyc_waiting: 3,
      kyc_overdue: 1,
      payout_changes: 0,
      sellers_approved: 0,
      sellers_total: 0,
      invites_open: 0,
    });
    expect(parseOverview(null).kyc_waiting).toBe(0);
  });

  it("invites only staff roles", () => {
    expect(isInvitableRole("finance")).toBe(true);
    expect(isInvitableRole("super_admin")).toBe(true);
    expect(isInvitableRole("rider")).toBe(false);
    expect(isInvitableRole(undefined)).toBe(false);
  });
});
