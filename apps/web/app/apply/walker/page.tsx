import type { Metadata } from "next";
import Link from "next/link";
import { WalkerApplyForm } from "../../../components/apply/WalkerApplyForm";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";
import {
  WALKER_TEXT,
  hoursText,
  parseWalkerApplication,
  radiusText,
} from "../../../lib/public/walker-apply";
import { supabaseServer } from "../../../lib/supabase/server";
import { sendCode } from "../../login/actions";

export const metadata: Metadata = {
  title: "Deliver on foot near your home",
  robots: { index: false },
};

/** Walking courier application (T-577 slice 1): email code -> details -> admin review. */
export default async function ApplyWalkerPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly lang?: string | string[] }>;
}) {
  const sp = await searchParams;
  const lang = sp.lang === "en" ? "en" : "ur";
  const t = WALKER_TEXT[lang];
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
      <WalkerApplyForm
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
        <input type="hidden" name="next" value="/apply/walker" />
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
        <button type="submit" className="rx-btn rx-btn--primary rx-btn--lg">
          {t.sendCode}
        </button>
      </form>
    );
  } else {
    const { data } = await supabase.rpc("my_walker_application");
    const app = parseWalkerApplication(data);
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
          <span dir="auto">
            {app.area}
            {lang === "ur" ? "، " : ", "}
            {app.city}
          </span>{" "}
          · {radiusText(lang, app.radiusM)} ·{" "}
          {app.days.map((d) => t.dayNames[d]).join(lang === "ur" ? "، " : ", ")} ·{" "}
          <span className="rx-ltr" dir="ltr" style={{ whiteSpace: "nowrap" }}>
            {hoursText(app.fromHour, app.toHour)}
          </span>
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
          <Link className="rx-langswitch" lang={other} href={`/apply/walker?lang=${other}`}>
            {other === "ur" ? "اردو" : "English"}
          </Link>
        </p>
        <h1 className="rx-h2">{t.title}</h1>
        <p>{t.intro}</p>
        <p className="rx-muted">{t.earnNote}</p>
        <section className="rx-card" style={{ marginTop: 16 }}>
          {body}
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
