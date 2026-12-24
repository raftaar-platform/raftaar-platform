import { describe, expect, it } from "vitest";
import { iso, isoBox, isoTile, nextScene } from "./iso";

describe("iso", () => {
  it("projects the origin to the origin", () => {
    expect(iso(0, 0)).toEqual([0, 0]);
  });
  it("moves right and down along x, left and down along y", () => {
    expect(iso(10, 0)).toEqual([8.7, 5]);
    expect(iso(0, 10)).toEqual([-8.7, 5]);
  });
  it("lifts by z", () => {
    expect(iso(0, 0, 7)).toEqual([0, -7]);
  });
  it("builds a box with three four-point faces", () => {
    const b = isoBox(0, 0, 10, 10, 5);
    for (const face of [b.top, b.left, b.right]) expect(face.split(" ")).toHaveLength(4);
    expect(b.top.startsWith("0,-5")).toBe(true);
  });
  it("builds a tile", () => {
    expect(isoTile(0, 0, 10, 10)).toBe("0,0 8.7,5 0,10 -8.7,5");
  });
  it("cycles scenes", () => {
    expect(nextScene(0, 5)).toBe(1);
    expect(nextScene(4, 5)).toBe(0);
    expect(nextScene(3, 0)).toBe(0);
  });
});
