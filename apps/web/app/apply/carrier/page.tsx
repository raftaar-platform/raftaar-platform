import type { Metadata } from "next";
import Link from "next/link";
import { CarrierApplyForm } from "../../../components/apply/CarrierApplyForm";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";
import {
  CARRIER_TEXT,
  type TravelMode,
  parseCarrierApplication,
  routeText,
} from "../../../lib/public/carrier-apply";
import { supabaseServer } from "../../../lib/supabase/server";
import { sendCode } from "../../login/actions";

export const metadata: Metadata = { title: "Carry parcels on your trip", robots: { index: false } };

/** Community carrier application (T-300 slice 1): email code -> details -> admin review. */
export default async function ApplyCarrierPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly lang?: string | string[] }>;
}) {
  const sp = await searchParams;
  const lang = sp.lang === "en" ? "en" : "ur";
  const t = CARRIER_TEXT[lang];
  const other = lang === "ur" ? "en" : "ur";
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const form = async (defaultName: string) => {
    const { data: c } = await supabase
      .from("cities")
      .select("id, name")
      .eq("country_code", "PK")
      .order("name");
    return (
      <CarrierApplyForm
        lang={lang}
        cities={(c ?? []) as { id: string; name: string }[]}
        defaultName={defaultName}
      />
    );
  };

  let body: React.ReactNode;
  if (!user) {
    body = (
      <form action={sendCode} className="rx-kyc__form">
        <h2 className="rx-h3" style={{ marginTop: 0 }}>
          {t.step1}
        </h2>
        <p className="rx-field__hint">{t.step1Hint}</p>
        <input type="hidden" name="lang" value={lang} />
        <input type="hidden" name="mode" value="signup" />
        <input type="hidden" name="next" value="/apply/carrier" />
        <input
          name="name"
          className="rx-input"
          dir="auto"
          aria-label={t.name}
          placeholder={t.name}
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
    );
  } else {
    const { data } = await supabase.rpc("my_community_carrier_application");
    const app = parseCarrierApplication(data);
    if (!app) {
      const { data: p } = await supabase
        .from("profiles")
        .select("full_name")
        .eq("id", user.id)
        .maybeSingle();
      body = await form(String((p as { full_name?: string } | null)?.full_name ?? ""));
    } else {
      const summary = (
        <p>
          {routeText(lang, app.fromCity, app.toCity)} ·{" "}
          {app.days.map((d) => t.dayNames[d]).join(lang === "ur" ? "، " : ", ")} ·{" "}
          {t.modes[app.mode as TravelMode] ?? app.mode}
        </p>
      );
      body =
        app.status === "REJECTED" ? (
          <>
            <h2 className="rx-h3" style={{ marginTop: 0 }}>
              {t.yours}
            </h2>
            <Banner tone="warning">
              {t.rejected}
              {app.reason ? `: ${app.reason}` : ""}
            </Banner>
            <h3 className="rx-h3">{t.again}</h3>
            {await form("")}
          </>
        ) : (
          <>
            <h2 className="rx-h3" style={{ marginTop: 0 }}>
              {t.yours}
            </h2>
            {summary}
            <Banner tone={app.status === "APPROVED" ? "success" : "info"}>
              {app.status === "APPROVED" ? t.approved : t.pending}
            </Banner>
            {app.status === "APPROVED" ? (
              <p>
                <Link className="rx-btn rx-btn--primary" href={`/carrier?lang=${lang}`}>
                  {lang === "ur" ? "میرے سفر کی آفرز دیکھیں" : "See trips on my route"}
                </Link>
              </p>
            ) : null}
          </>
        );
    }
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
        <p style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
          <Link href={`/join?lang=${lang}`}>← {t.terms}</Link>
          <Link className="rx-langswitch" lang={other} href={`/apply/carrier?lang=${other}`}>
            {other === "ur" ? "اردو" : "English"}
          </Link>
        </p>
        <h1 className="rx-h2">{t.title}</h1>
        <p>{t.intro}</p>
        <section className="rx-card" style={{ marginTop: 16 }}>
          {body}
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
