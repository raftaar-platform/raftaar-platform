import type { Metadata } from "next";
import { CounterBooking } from "../../../components/counter/CounterBooking";
import { CounterShell } from "../../../components/counter/CounterShell";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { COUNTER_TEXT } from "../../../lib/counter/counter-text";

export const metadata: Metadata = { title: "Counter (sample)", robots: { index: false } };

export default async function CounterSample({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly lang?: string | string[] }>;
}) {
  const { lang: q } = await searchParams;
  const lang = q === "en" ? "en" : "ur";
  return (
    <>
      <SiteHeader />
      <main
        className="rx-container rx-section rx-counter"
        style={{ paddingTop: 24 }}
        lang={lang}
        dir={lang === "ur" ? "rtl" : "ltr"}
      >
        <h1 className="rx-h2">{COUNTER_TEXT[lang].title}</h1>
        <p className="rx-field__hint">
          {COUNTER_TEXT[lang].outlet}: <strong dir="ltr">ISB-OUT-01</strong> · Islamabad
        </p>
        <CounterShell lang={lang} />
        <CounterBooking
          lang={lang}
          node="00000000-0000-4000-8000-000000000001"
          nodeCity={null}
          cities={[
            { id: "00000000-0000-4000-8000-000000000011", name: "Islamabad" },
            { id: "00000000-0000-4000-8000-000000000012", name: "Rawalpindi" },
          ]}
          bookingKey="sample-booking-key"
        />
      </main>
      <SiteFooter />
    </>
  );
}
