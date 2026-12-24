import { isCustomerReferralCode, normaliseCustomerReferralCode } from "@raftaar/domain";
import type { Metadata } from "next";
import { pageMeta } from "../../lib/public/seo";
import Link from "next/link";
import { Banner } from "../../components/ui/Feedback";
import { SendForm } from "../../components/send/SendForm";
import { SiteFooter, SiteHeader } from "../../components/SiteChrome";
import { pickupDates } from "../../lib/public/customer-pickup";
import { SEND_TEXT } from "../../lib/public/customer-pickup-text";
import { supabaseServer } from "../../lib/supabase/server";
import { sendCode } from "../login/actions";

export const metadata: Metadata = pageMeta("/send", "Send a parcel from home");

/** Home pickup for anyone (T-122, ADR 0014): email code, then the booking form. */
export default async function SendPage({
  searchParams,
}: {
  readonly searchParams: Promise<{
    readonly lang?: string | string[];
    readonly ref?: string | string[];
  }>;
}) {
  const sp = await searchParams;
  const lang = sp.lang === "en" ? "en" : "ur";
  const t = SEND_TEXT[lang];
  const other = lang === "ur" ? "en" : "ur";
  // T-074: an invitation /send?ref=RC-XXXXXX (from /send/refer) shows the code to enter.
  const rawRef = typeof sp.ref === "string" ? normaliseCustomerReferralCode(sp.ref) : "";
  const ref = isCustomerReferralCode(rawRef) ? rawRef : null;
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  let cities: { id: string; name: string }[] = [];
  let name = "";
  let credit = 0;
  if (user) {
    const [{ data: c }, { data: p }, { data: cr }] = await Promise.all([
      supabase.from("cities").select("id, name").eq("country_code", "PK").order("name"),
      supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
      supabase.from("customer_credits").select("amount_minor").eq("profile_id", user.id),
    ]);
    credit = ((cr ?? []) as { amount_minor: number }[]).reduce((a, x) => a + x.amount_minor, 0);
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
        {ref ? (
          <Banner tone="info">
            {lang === "ur" ? "آپ کو دعوت ملی ہے" : "You were invited"}:{" "}
            <strong className="rx-ltr">{ref}</strong> —{" "}
            {lang === "ur"
              ? "سائن اِن کے بعد یہ کوڈ لگائیں، پہلی بکنگ Rs 50 کم میں۔"
              : "sign in, then enter this code: Rs 50 off your first booking."}
          </Banner>
        ) : null}
        <h1 className="rx-h2">{t.title}</h1>
        <p>{t.lead}</p>
        <section className="rx-card" style={{ marginTop: 16 }}>
          {user ? (
            <>
              <p style={{ textAlign: "end", marginTop: 0 }}>
                <Link href={`/send/bookings?lang=${lang}`}>{t.myBookings}</Link>
                {" · "}
                <Link href={`/send/refer?lang=${lang}`}>
                  {lang === "ur" ? "دوست کو دعوت، Rs 50 کمائیں" : "Invite a friend, earn Rs 50"}
                </Link>
              </p>
              <SendForm
                lang={lang}
                cities={cities}
                dates={pickupDates(new Date())}
                bookingKey={crypto.randomUUID()}
                defaultName={name}
                creditMinor={credit}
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
              <input type="hidden" name="next" value={ref ? "/send/refer" : "/send"} />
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
