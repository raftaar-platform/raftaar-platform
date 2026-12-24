import { describe, expect, it } from "vitest";
import { addressGaps } from "./address-check";

describe("address check", () => {
  it("complete addresses in English, Roman Urdu and Urdu pass", () => {
    expect(addressGaps("House 12, Street 7, G-9/3, near Karachi Company")).toEqual([]);
    expect(addressGaps("Ghar 45, gali 3, mohalla Rehmanpura, nazd jamia masjid")).toEqual([]);
    expect(addressGaps("مکان 12، گلی 4، محلہ اسلام پورہ، نزد مسجد")).toEqual([]);
    expect(addressGaps("مکان ۱۲، گلی ۴، نزد چوک")).toEqual([]);
  });
  it("points out what is missing", () => {
    expect(addressGaps("Shop 4, Blue Area Islamabad")).toEqual(["street", "landmark"]);
    expect(addressGaps("Main Street, near Faisal Masjid")).toEqual(["number"]);
    expect(addressGaps("House 5 Block C")).toEqual(["landmark"]);
    expect(addressGaps("short")).toEqual(["number", "street", "landmark"]);
  });
  it("does not read words inside other words", () => {
    // "start" contains "st", "parking" contains "park": neither should count.
    expect(addressGaps("House 9 start parking")).toEqual(["street", "landmark"]);
  });
});
