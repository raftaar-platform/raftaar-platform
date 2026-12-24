import { describe, expect, it } from "vitest";
import {
  canChangeFromList,
  changedFields,
  editErrorFrom,
  gramsToKg,
  localPhone,
  parseHistory,
} from "../lib/booking/edit-parcel";

const details = {
  name: "Ahmed",
  phone: "+923001234567",
  email: null,
  address: "House 1",
  city: "00000000-0000-4000-8000-000000000001",
  weight_g: 1250,
  cod_minor: 100000,
  declared_minor: 0,
  total_minor: 18000,
};

describe("edit parcel", () => {
  it("reads history defensively", () => {
    const h = parseHistory({
      awb: "REPK0000000018",
      state: "BOOKED",
      version: 3,
      editable: true,
      cancellable: true,
      current: details,
      versions: [
        { no: 1, saved_at: "2026-12-02T10:00:00Z", details: { ...details, name: "Old" } },
        { no: "x" },
      ],
    });
    expect(h?.versions).toHaveLength(1);
    expect(h?.current.weightG).toBe(1250);
    expect(parseHistory({ awb: "X", state: "FLYING", version: 1, current: details })).toBeNull();
  });

  it("maps database errors", () => {
    expect(editErrorFrom("CHANGED_BY_SOMEONE_ELSE")).toBe("stale");
    expect(editErrorFrom("NOT_EDITABLE:IN_HUB")).toBe("locked");
    expect(editErrorFrom("COD_OVER_LIMIT:1000000")).toBe("cod_limit");
    expect(editErrorFrom("REASON_REQUIRED")).toBe("reason");
    expect(editErrorFrom("boom")).toBe("failed");
  });

  it("formats fields and finds differences", () => {
    expect(gramsToKg(1250)).toBe("1.25");
    expect(localPhone("+923001234567")).toBe("03001234567");
    const h = parseHistory({ awb: "A", state: "BOOKED", version: 1, current: details });
    if (!h) throw new Error("history");
    const a = h.current;
    const b = { ...a, address: "House 9", codMinor: 0 };
    expect(changedFields(a, b)).toEqual(["address", "codMinor"]);
  });

  it("offers change only before pickup", () => {
    expect(canChangeFromList("BOOKED")).toBe(true);
    expect(canChangeFromList("PICKUP_FAILED")).toBe(true);
    expect(canChangeFromList("IN_HUB")).toBe(false);
    expect(canChangeFromList("CANCELLED")).toBe(false);
  });
});
