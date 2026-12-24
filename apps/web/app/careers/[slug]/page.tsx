import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { JobApplyForm } from "../../../components/careers/JobApplyForm";
import { Banner } from "../../../components/ui/Feedback";
import { CAREERS_TEXT, parseOpenings, SLUG } from "../../../lib/public/careers";
import { supabaseServer } from "../../../lib/supabase/server";
import { sendCode } from "../../login/actions";

export const metadata: Metadata = { title: "Apply", robots: { index: false } };

/** One opening: requirements, email sign-in, then the careers form with a CV. */
export default async function CareerApplyPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly slug: string }>;
  readonly searchParams: Promise<{ readonly lang?: string | string[] }>;
}) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  if (!SLUG.test(slug)) notFound();
  const lang = sp.lang === "en" ? "en" : "ur";
  const t = CAREERS_TEXT[lang];
  const supabase = await supabaseServer();
  const { data } = await supabase
    .from("job_openings")
    .select(
      "id, slug, work_type, title_en, title_ur, summary_en, summary_ur, eligibility_en, eligibility_ur, apply_path",
    )
    .eq("slug", slug)
    .eq("active", true)
    .limit(1);
  const o = parseOpenings(data)[0];
  if (!o) notFound();
  if (o.applyPath) redirect(`${o.applyPath}?lang=${lang}`);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  let body: React.ReactNode;
  if (!user) {
    body = (
      <form action={sendCode} className="rx-kyc__form">
        <h2 className="rx-h3" style={{ marginTop: 0 }}>
          {t.signIn}
        </h2>
        <p className="rx-field__hint">{t.signInHint}</p>
        <input type="hidden" name="lang" value={lang} />
        <input type="hidden" name="mode" value="signup" />
        <input type="hidden" name="next" value={`/careers/${o.slug}`} />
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
    const [{ data: mine }, { data: cities }, { data: p }] = await Promise.all([
      supabase.rpc("my_job_applications"),
      supabase
        .from("cities")
        .select("id, name")
        .eq("country_code", "PK")
        .eq("active", true)
        .order("name"),
      supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
    ]);
    const apps = (Array.isArray(mine) ? mine : []) as {
      ref: string;
      opening: string;
      status: keyof typeof t.status;
    }[];
    const here = apps.filter((a) => a.opening === o.slug);
    const open = here.some((a) => a.status === "NEW" || a.status === "SHORTLISTED");
    body = (
      <>
        {here.length > 0 ? (
          <>
            <h2 className="rx-h3" style={{ marginTop: 0 }}>
              {t.yours}
            </h2>
            {here.map((a) => (
              <Banner key={a.ref} tone={a.status === "REJECTED" ? "warning" : "info"}>
                <strong className="rx-ltr" dir="ltr">
                  {a.ref}
                </strong>{" "}
                · {t.status[a.status] ?? a.status}
              </Banner>
            ))}
          </>
        ) : null}
        {open ? null : (
          <JobApplyForm
            lang={lang}
            opening={o.id}
            name={String((p as { full_name?: string } | null)?.full_name ?? "")}
            cities={(cities ?? []) as { id: string; name: string }[]}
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
        style={{ paddingTop: 24, maxWidth: 760 }}
        lang={lang}
        dir={lang === "ur" ? "rtl" : "ltr"}
      >
        <p>
          <Link href={`/careers?lang=${lang}`}>← {t.back}</Link>
        </p>
        <h1 className="rx-h2">{o.title[lang]}</h1>
        <p>{o.summary[lang]}</p>
        {o.eligibility[lang].length > 0 ? (
          <section className="rx-card">
            <h2 className="rx-h3" style={{ marginTop: 0 }}>
              {t.eligibility}
            </h2>
            <ul>
              {o.eligibility[lang].map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </section>
        ) : null}
        <section className="rx-card" style={{ marginTop: 16 }}>
          {body}
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
