import { describe, expect, it } from "vitest";
import { currentStep, type LoadRoute, stepDone } from "./load-bus";

const base: LoadRoute = {
  corridor: "c",
  destination: "d",
  label: "RYK → LHE",
  crates: [],
  manifests: [],
};
const crate = (status: "OPEN" | "SEALED", parcels: number) => ({
  id: `${status}${parcels}`,
  code: "CR-1",
  parcels,
  seal: status === "SEALED" ? "S-1234" : null,
  status,
});
const man = (status: "DRAFT" | "LOCKED", crates: number, conductor: string | null = null) => ({
  id: status,
  code: "MF-1",
  vehicle: "LES 1234",
  crates,
  status,
  conductor,
});

describe("load the bus steps", () => {
  it("starts with crates when nothing is open", () => {
    expect(currentStep(base)).toBe("crates");
    expect(stepDone(base, "crates")).toBe(false);
  });
  it("an empty open crate still needs parcels", () => {
    expect(currentStep({ ...base, crates: [crate("OPEN", 0)] })).toBe("crates");
  });
  it("a filled open crate goes to seal", () => {
    const r = { ...base, crates: [crate("OPEN", 5)] };
    expect(currentStep(r)).toBe("seal");
    expect(stepDone(r, "crates")).toBe(true);
    expect(stepDone(r, "seal")).toBe(false);
  });
  it("sealed crates go to the manifest", () => {
    const r = { ...base, crates: [crate("SEALED", 5)] };
    expect(currentStep(r)).toBe("manifest");
    expect(stepDone(r, "seal")).toBe(true);
    expect(stepDone(r, "manifest")).toBe(false);
  });
  it("a draft with crates stays on manifest until locked", () => {
    expect(currentStep({ ...base, manifests: [man("DRAFT", 2)] })).toBe("manifest");
  });
  it("a locked bus without a conductor goes to the conductor step", () => {
    const r = { ...base, manifests: [man("LOCKED", 2)] };
    expect(currentStep(r)).toBe("conductor");
    expect(stepDone(r, "manifest")).toBe(true);
    expect(stepDone(r, "conductor")).toBe(false);
    expect(stepDone({ ...base, manifests: [man("LOCKED", 2, "Ahmed")] }, "conductor")).toBe(true);
  });
  it("a new crate after a bus left starts a fresh round", () => {
    const r = { ...base, crates: [crate("OPEN", 3)], manifests: [man("LOCKED", 2, "Ahmed")] };
    expect(stepDone(r, "crates")).toBe(true);
    expect(stepDone(r, "seal")).toBe(false);
    expect(stepDone(r, "manifest")).toBe(false);
    expect(currentStep(r)).toBe("seal");
  });
});
