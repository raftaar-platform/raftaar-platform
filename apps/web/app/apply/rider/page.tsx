import type { Metadata } from "next";
import Link from "next/link";
import { isRiderReferralCode, normaliseRiderReferralCode } from "@raftaar/domain";
import { RiderApplyForm } from "../../../components/apply/RiderApplyForm";
import { RiderDocUpload } from "../../../components/apply/RiderDocUpload";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";
import { APPLY_TEXT, needsUpload, parseApplication } from "../../../lib/public/rider-apply";
import { supabaseServer } from "../../../lib/supabase/server";
import { sendCode } from "../../login/actions";

export const metadata: Metadata = { title: "Apply to ride", robots: { index: false } };

/** Rider application (T-126): email code -> details -> documents -> review -> active. */
export default async function ApplyRiderPage({
  searchParams,
}: {
  readonly searchParams: Promise<{
    readonly lang?: string | string[];
    readonly ref?: string | string[];
  }>;
}) {
  const sp = await searchParams;
  const lang = sp.lang === "en" ? "en" : "ur";
  const t = APPLY_TEXT[lang];
  const other = lang === "ur" ? "en" : "ur";
  // T-074 (riders): an invitation link /apply/rider?ref=RD-XXXXXX shows the code to enter after applying.
  const rawRef = typeof sp.ref === "string" ? normaliseRiderReferralCode(sp.ref) : "";
  const ref = isRiderReferralCode(rawRef) ? rawRef : null;
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();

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
        <input type="hidden" name="next" value="/apply/rider" />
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
    const { data } = await supabase.rpc("my_rider_application");
    const app = parseApplication(data);
    if (!app) {
      const [{ data: c }, { data: p }] = await Promise.all([
        supabase.from("cities").select("id, name").eq("country_code", "PK").order("name"),
        supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
      ]);
      body = (
        <RiderApplyForm
          lang={lang}
          cities={(c ?? []) as { id: string; name: string }[]}
          defaultName={String((p as { full_name?: string } | null)?.full_name ?? "")}
        />
      );
    } else if (app.active) {
      body = (
        <>
          <Banner tone="success">{t.active}</Banner>
          <p>
            <Link className="rx-btn rx-btn--primary" href={`/rider?lang=${lang}`}>
              {t.openApp}
            </Link>
          </p>
        </>
      );
    } else {
      const allSent = app.documents.every((d) => !needsUpload(d));
      body = (
        <>
          <h2 className="rx-h3" style={{ marginTop: 0 }}>
            {t.progress} · {app.city} ·{" "}
            {t.vehicles[app.vehicle as keyof typeof t.vehicles] ?? app.vehicle}
          </h2>
          {allSent ? <Banner tone="info">{t.allSent}</Banner> : null}
          {app.documents.map((d) => (
            <div key={d.kind} className="rx-card" style={{ marginTop: 12, boxShadow: "none" }}>
              <strong>{t.docs[d.kind]}</strong> ·{" "}
              <span>{d.status ? t.status[d.status] : t.status.none}</span>
              {d.status === "REJECTED" && d.reason ? (
                <p className="rx-field__hint">{d.reason}</p>
              ) : null}
              {needsUpload(d) ? <RiderDocUpload lang={lang} kind={d.kind} /> : null}
            </div>
          ))}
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
          <Link href={`/join/rider?lang=${lang}`}>← {t.terms}</Link>
          <Link className="rx-langswitch" lang={other} href={`/apply/rider?lang=${other}`}>
            {other === "ur" ? "اردو" : "English"}
          </Link>
        </p>
        {ref ? (
          <Banner tone="info">
            {lang === "ur" ? "آپ کو دعوت ملی ہے" : "You were invited"}:{" "}
            <strong className="rx-ltr">{ref}</strong> —{" "}
            {lang === "ur"
              ? "درخواست دینے کے بعد یہ کوڈ لگائیں: 50 ڈیلیوریوں پر Rs 500 بونس۔"
              : "after you apply, enter this code: Rs 500 bonus at 50 deliveries."}{" "}
            <Link href={`/rider/refer?lang=${lang}&ref=${ref}`}>
              {lang === "ur" ? "کوڈ لگائیں" : "Enter the code"}
            </Link>
          </Banner>
        ) : null}
        <h1 className="rx-h2">{t.title}</h1>
        <section className="rx-card" style={{ marginTop: 16 }}>
          {body}
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
