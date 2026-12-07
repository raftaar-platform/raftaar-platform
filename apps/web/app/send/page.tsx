import type { Metadata } from "next";
import Link from "next/link";
import { SendForm } from "../../components/send/SendForm";
import { SiteFooter, SiteHeader } from "../../components/SiteChrome";
import { pickupDates } from "../../lib/customer-pickup";
import { SEND_TEXT } from "../../lib/customer-pickup-text";
import { supabaseServer } from "../../lib/supabase/server";
import { sendCode } from "../login/actions";

export const metadata: Metadata = {
  title: "Send a parcel from home",
  description:
    "Book a home pickup anywhere we serve in Pakistan. No account needed; pay the rider at pickup.",
};

/** Home pickup for anyone (T-122, ADR 0014): email code, then the booking form. */
export default async function SendPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly lang?: string | string[] }>;
}) {
  const sp = await searchParams;
  const lang = sp.lang === "en" ? "en" : "ur";
  const t = SEND_TEXT[lang];
  const other = lang === "ur" ? "en" : "ur";
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  let cities: { id: string; name: string }[] = [];
  let name = "";
  if (user) {
    const [{ data: c }, { data: p }] = await Promise.all([
      supabase.from("cities").select("id, name").eq("country_code", "PK").order("name"),
      supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
    ]);
    cities = (c ?? []) as { id: string; name: string }[];
    name = String((p as { full_name?: string } | null)?.full_name ?? "");
  }

  return (
    <>
      <SiteHeader />
      <main
        className="rx-container rx-section"
        style={{ paddingTop: 24, maxWidth: 720 }}
        lang={lang}
        dir={lang === "ur" ? "rtl" : "ltr"}
      >
        <p style={{ textAlign: "end" }}>
          <Link className="rx-langswitch" lang={other} href={`/send?lang=${other}`}>
            {other === "ur" ? "اردو" : "English"}
          </Link>
        </p>
        <h1 className="rx-h2">{t.title}</h1>
        <p>{t.lead}</p>
        <section className="rx-card" style={{ marginTop: 16 }}>
          {user ? (
            <>
              <p style={{ textAlign: "end", marginTop: 0 }}>
                <Link href={`/send/bookings?lang=${lang}`}>{t.myBookings}</Link>
              </p>
              <SendForm
                lang={lang}
                cities={cities}
                dates={pickupDates(new Date())}
                bookingKey={crypto.randomUUID()}
                defaultName={name}
              />
            </>
          ) : (
            <form action={sendCode} className="rx-kyc__form">
              <h2 className="rx-h3" style={{ marginTop: 0 }}>
                {t.step1}
              </h2>
              <p className="rx-field__hint">{t.step1Hint}</p>
              <input type="hidden" name="lang" value={lang} />
              <input type="hidden" name="mode" value="signup" />
              <input type="hidden" name="next" value="/send" />
              <input
                name="name"
                className="rx-input"
                dir="auto"
                aria-label={t.yourName}
                placeholder={t.yourName}
                required
                minLength={2}
                maxLength={120}
                autoComplete="name"
              />
              <input
                name="email"
                type="email"
                className="rx-input rx-ltr"
                dir="ltr"
                aria-label={t.email}
                placeholder={t.email}
                required
                maxLength={254}
                autoComplete="email"
              />
              <button type="submit" className="rx-btn rx-btn--primary">
                {t.sendCode}
              </button>
            </form>
          )}
        </section>
        <p className="rx-field__hint" style={{ marginTop: 16 }}>
          {t.sellerNote} <Link href={`/login?lang=${lang}&mode=signup`}>{t.sellerLink}</Link>
        </p>
      </main>
      <SiteFooter />
    </>
  );
}
