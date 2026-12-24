import Link from "next/link";
import { sendCode } from "../../app/login/actions";
import { PARTNER_TEXT, type PartnerKind, parsePartnerApps } from "../../lib/public/partner-apply";
import { supabaseServer } from "../../lib/supabase/server";
import { SiteFooter, SiteHeader } from "../SiteChrome";
import { Banner } from "../ui/Feedback";
import { PartnerApplyForm } from "./PartnerApplyForm";

/** Shared page for /apply/outlet and /apply/hub (T-127 / T-128). */
export async function PartnerApplyPage({
  kind,
  lang,
}: {
  readonly kind: PartnerKind;
  readonly lang: "en" | "ur";
}) {
  const t = PARTNER_TEXT[lang];
  const other = lang === "ur" ? "en" : "ur";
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
        <input type="hidden" name="next" value={`/apply/${kind}`} />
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
    );
  } else {
    const [{ data: apps }, { data: c }, { data: p }] = await Promise.all([
      supabase.rpc("my_partner_applications"),
      supabase.from("cities").select("id, name").eq("country_code", "PK").order("name"),
      supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
    ]);
    const mine = parsePartnerApps(apps).filter((a) => a.kind === kind);
    const open = mine.some((a) => a.status === "PENDING" || a.status === "APPROVED");
    body = (
      <>
        {mine.length > 0 ? (
          <>
            <h2 className="rx-h3" style={{ marginTop: 0 }}>
              {t.yours}
            </h2>
            {mine.map((a) => (
              <Banner
                key={a.ref}
                tone={
                  a.status === "APPROVED" ? "success" : a.status === "REJECTED" ? "warning" : "info"
                }
              >
                <strong className="rx-ltr" dir="ltr">
                  {a.ref}
                </strong>{" "}
                · {a.business} · {a.city} · {t.status[a.status]}
                {a.status === "REJECTED" && a.reason ? (
                  <>
                    <br />
                    {a.reason} {t.again}
                  </>
                ) : null}
                {a.status === "APPROVED" ? (
                  <>
                    {" "}
                    <Link href={kind === "outlet" ? `/counter?lang=${lang}` : `/hub?lang=${lang}`}>
                      {kind === "outlet" ? t.approvedOutlet : t.approvedHub}
                    </Link>
                  </>
                ) : null}
              </Banner>
            ))}
          </>
        ) : null}
        {open ? null : (
          <PartnerApplyForm
            lang={lang}
            kind={kind}
            cities={(c ?? []) as { id: string; name: string }[]}
            defaultName={String((p as { full_name?: string } | null)?.full_name ?? "")}
          />
        )}
      </>
    );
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
          <Link href={`/join/${kind}?lang=${lang}`}>← {t.terms}</Link>
          <Link className="rx-langswitch" lang={other} href={`/apply/${kind}?lang=${other}`}>
            {other === "ur" ? "اردو" : "English"}
          </Link>
        </p>
        <h1 className="rx-h2">{t.title[kind]}</h1>
        <section className="rx-card" style={{ marginTop: 16 }}>
          {body}
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
