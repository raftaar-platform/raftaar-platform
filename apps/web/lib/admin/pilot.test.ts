import { describe, expect, it } from "vitest";
import {
  corridorsFlowing,
  dailyUpdateText,
  goLiveChecks,
  PILOT_NEXT_STEP,
  PILOT_STAGE_LABEL,
  PILOT_STAGES,
  pilotInviteText,
  whatsappLink,
} from "./pilot";

describe("pilot", () => {
  it("labels and next steps cover every stage", () => {
    for (const s of PILOT_STAGES) {
      expect(PILOT_STAGE_LABEL[s]).toBeTruthy();
      expect(PILOT_NEXT_STEP[s]).toBeTruthy();
    }
  });
  it("builds a wa.me link for a PK mobile", () => {
    expect(whatsappLink("03001234567", "hi")).toBe("https://wa.me/923001234567?text=hi");
    expect(whatsappLink(null, "a b")).toBe("https://wa.me/?text=a%20b");
  });
  it("invite text carries the email and seller link", () => {
    const t = pilotInviteText("Test Shop", "shop@example.test");
    expect(t).toContain("shop@example.test");
    expect(t).toContain("https://raftaarexpress.pk/seller");
  });
});

describe("go-live", () => {
  const base = {
    corridors: [
      { active: true, contract_active: true, delivered: 1 },
      { active: true, contract_active: true, delivered: 0 },
    ],
    finance_users: 2,
    riders_active: 3,
    active_rate_card: true,
    open_alerts: 0,
    staff_ready: 5,
    staff_total: 5,
    pilots_live: 10,
  };
  it("passes when everything is in place", () => {
    expect(goLiveChecks(base).every((c) => c.ok)).toBe(true);
    expect(corridorsFlowing(base.corridors)).toBe(1);
  });
  it("fails each gap", () => {
    const bad = goLiveChecks({
      ...base,
      finance_users: 1,
      staff_ready: 4,
      pilots_live: 9,
      open_alerts: 1,
    });
    expect(bad.filter((c) => !c.ok).map((c) => c.key)).toEqual([
      "finance",
      "training",
      "pilots",
      "alerts",
    ]);
    expect(
      goLiveChecks({ ...base, staff_total: 0, staff_ready: 0 }).find((c) => c.key === "training")
        ?.ok,
    ).toBe(false);
  });
  it("writes the daily update", () => {
    const t = dailyUpdateText(
      {
        business_name: "Test Shop",
        contact_phone: null,
        seller_no: 1,
        booked: 3,
        delivered: 2,
        cod_delivered_minor: 700000,
        failed: 1,
        open: 4,
      },
      "2026-12-22",
    );
    expect(t).toContain("Rs 7,000");
    expect(t).toContain("Test Shop");
  });
});
