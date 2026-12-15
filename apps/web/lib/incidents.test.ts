import { describe, expect, it } from "vitest";
import { incidentError, parseOperatorRows } from "./incidents";

describe("incidents helpers", () => {
  it("maps refusals", () => {
    expect(incidentError("NOT_HUB_MANAGER")).toBe("not_manager");
    expect(incidentError("INCIDENT_ALREADY_RESOLVED")).toBe("already");
    expect(incidentError("NOTE_REQUIRED")).toBe("note");
    expect(incidentError(undefined)).toBe("failed");
  });
  it("scores operator rows with the domain rule", () => {
    const rows = parseOperatorRows([
      {
        operator_name: "Bus Co",
        trips: 10,
        late_trips: 0,
        crates_received: 20,
        seal_problems: 0,
        parcels_expected: 200,
        parcels_missing: 0,
      },
      {
        operator_name: "New Co",
        trips: 1,
        late_trips: 0,
        crates_received: 2,
        seal_problems: 0,
        parcels_expected: 20,
        parcels_missing: 0,
      },
    ]);
    expect(rows[0]).toMatchObject({ name: "Bus Co", score: 100, band: "good" });
    expect(rows[1]).toMatchObject({ score: null, band: "new" });
    expect(parseOperatorRows(null)).toEqual([]);
  });
});
