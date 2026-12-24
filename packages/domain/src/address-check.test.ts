import { describe, expect, it } from "vitest";
import { addressGaps, cityInAddress } from "./address-check";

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

describe("cityInAddress (T-549)", () => {
  const cities = [
    { id: "isb", name: "Islamabad" },
    { id: "rwp", name: "Rawalpindi" },
    { id: "ryk", name: "Rahim Yar Khan" },
    { id: "sdq", name: "Sadiqabad" },
  ];
  it("finds one city in English, joined-up English or Urdu", () => {
    expect(cityInAddress("House 12, Street 4, G-9/3 Islamabad", cities)).toBe("isb");
    expect(cityInAddress("Shop 5 Shahi Road, Rahimyarkhan", cities)).toBe("ryk");
    expect(cityInAddress("مکان 7، گلی 3، اسلم ٹاؤن صادق آباد", cities)).toBe("sdq");
  });
  it("picks nothing when no city or more than one city appears", () => {
    expect(cityInAddress("House 12, near the big mosque", cities)).toBeNull();
    expect(cityInAddress("Islamabad Highway, Rawalpindi", cities)).toBeNull();
    expect(cityInAddress("", cities)).toBeNull();
  });
});
