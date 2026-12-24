import type { Metadata } from "next";
import { LabelSheet } from "../../../components/labels/LabelSheet";
import type { LabelData } from "../../../lib/booking/labels";

export const metadata: Metadata = { title: "Shipping labels (sample)", robots: { index: false } };

/** Obviously fake parcels: the gallery shows the label layout only. */
const SAMPLE: readonly LabelData[] = [
  {
    awb: "REPK4829135708",
    service: "inter_city",
    bookedAt: "2026-12-01T05:00:00Z",
    sellerName: "Sample Shop",
    sellerPhone: "+923000000000",
    originCity: "Islamabad",
    receiverName: "Ahmed",
    receiverPhone: "+923001234567",
    receiverAddress: "House 1, Street 2, near the green mosque, Saddar Bazaar",
    destinationCity: "Rawalpindi",
    weightGrams: 800,
    codMinor: 350_000,
  },
  {
    awb: "REPK7310264952",
    service: "intra_city",
    bookedAt: "2026-12-01T05:00:00Z",
    sellerName: "Sample Shop",
    sellerPhone: null,
    originCity: "Islamabad",
    receiverName: "Sana",
    receiverPhone: "+923111234567",
    receiverAddress: "Flat 3, Blue Area",
    destinationCity: "Islamabad",
    weightGrams: 400,
    codMinor: 0,
  },
];

/** Design gallery: shipping labels (T-058). */
export default async function LabelsSample({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly lang?: string | string[] }>;
}) {
  const { lang: q } = await searchParams;
  return <LabelSheet labels={SAMPLE} lang={q === "ur" ? "ur" : "en"} backHref="/design" />;
}
