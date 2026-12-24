import Link from "next/link";
import type { BookingGate } from "../../lib/booking/booking-context";
import { BOOKING_TEXT, type BookingLang } from "../../lib/booking/booking-text";
import { whatsapp } from "../../lib/public/contact";
import { Banner } from "../ui/Feedback";

/** What a seller sees when booking is not open yet, with the way forward (T-054, T-055). */
export function BookingClosed({
  gate,
  lang,
}: {
  readonly gate: Exclude<BookingGate, "open" | "no_seller">;
  readonly lang: BookingLang;
}) {
  const t = BOOKING_TEXT[lang];
  return gate === "in_review" ? (
    <section className="rx-card">
      <Banner tone="info">{t.closedReview}</Banner>
      <Link
        href={`/seller/onboarding?lang=${lang}`}
        className="rx-btn rx-btn--secondary"
        style={{ marginTop: 16 }}
      >
        {t.finish}
      </Link>
    </section>
  ) : (
    <section className="rx-card">
      <Banner tone="info">{t.closedRates}</Banner>
      <a
        href={whatsapp("Assalam-o-Alaikum, I want to book a pickup.")}
        target="_blank"
        rel="noopener noreferrer"
        className="rx-btn rx-btn--primary"
        style={{ marginTop: 16 }}
      >
        {t.whatsapp}
      </a>
    </section>
  );
}
