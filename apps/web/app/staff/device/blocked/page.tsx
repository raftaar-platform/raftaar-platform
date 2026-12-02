import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "../../../../components/SiteChrome";
import { Banner } from "../../../../components/ui/Feedback";

export const metadata: Metadata = { title: "Device not allowed", robots: { index: false } };

const T = {
  revoked: {
    en: "This device has been switched off for your staff account. Please use your registered device, or ask a super admin.",
    ur: "آپ کے اسٹاف اکاؤنٹ کے لیے یہ آلہ بند کر دیا گیا ہے۔ اپنا رجسٹرڈ آلہ استعمال کریں یا سپر ایڈمن سے رابطہ کریں۔",
  },
  limit: {
    en: "Your account already has the most devices allowed. Ask a super admin to switch off an old device, then sign in again.",
    ur: "آپ کے اکاؤنٹ پر پہلے ہی زیادہ سے زیادہ آلات رجسٹر ہیں۔ سپر ایڈمن سے پرانا آلہ بند کروائیں، پھر دوبارہ لاگ اِن کریں۔",
  },
  error: {
    en: "We could not check this device. Please try again in a minute.",
    ur: "یہ آلہ چیک نہیں ہو سکا۔ ایک منٹ بعد دوبارہ کوشش کریں۔",
  },
} as const;

export default async function DeviceBlocked({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly why?: string }>;
}) {
  const { why } = await searchParams;
  const k = why === "revoked" || why === "limit" ? why : "error";
  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 24, maxWidth: 640 }}>
        <h1 className="rx-h2" lang="ur" dir="rtl">
          آلہ کی اجازت نہیں
        </h1>
        <Banner tone="warning">
          <span lang="ur" dir="rtl" style={{ display: "block" }}>
            {T[k].ur}
          </span>
          <span style={{ display: "block", marginTop: 8 }}>{T[k].en}</span>
        </Banner>
      </main>
      <SiteFooter />
    </>
  );
}
