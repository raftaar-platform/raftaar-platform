import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { SOP_CARDS } from "../../../lib/staff/sop-cards";
import { supabaseServer } from "../../../lib/supabase/server";

export const metadata: Metadata = { title: "SOP cards", robots: { index: false } };
export const dynamic = "force-dynamic";

const T = {
  ur: {
    title: "کام کے طریقے (SOP کارڈز)",
    lead: "ہر کام کے مراحل ترتیب سے۔ پرنٹ کر کے ڈیسک پر رکھیں۔",
    screen: "اسکرین",
    never: "کبھی نہیں",
    check: "عملی ٹیسٹ (ٹرینر چیک کرے گا)",
    print: "پرنٹ کریں",
  },
  en: {
    title: "SOP cards",
    lead: "The steps for each job, in order. Print and keep at the desk.",
    screen: "Screen",
    never: "Never",
    check: "Hands-on check (signed by the trainer)",
    print: "Print",
  },
} as const;

/** Printable SOP cards for pilot staff (T-200). Signed-in staff only. */
export default async function SopPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly lang?: string; readonly card?: string }>;
}) {
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/staff/sop");
  const sp = await searchParams;
  const lang = sp.lang === "en" ? "en" : "ur";
  const other = lang === "ur" ? "en" : "ur";
  const t = T[lang];
  const cards = SOP_CARDS.filter((c) => !sp.card || c.id === sp.card);
  return (
    <>
      <SiteHeader />
      <main
        className="rx-container rx-section"
        style={{ paddingTop: 24 }}
        lang={lang}
        dir={lang === "ur" ? "rtl" : "ltr"}
      >
        <p style={{ display: "flex", justifyContent: "space-between" }}>
          <Link
            className="rx-langswitch"
            lang={other}
            href={`/staff/sop?lang=${other}${sp.card ? `&card=${sp.card}` : ""}`}
          >
            {other === "ur" ? "اردو" : "English"}
          </Link>
        </p>
        <h1 className="rx-h2">{t.title}</h1>
        <p className="rx-lead">{t.lead}</p>
        <div className="rx-kyc__steps">
          {cards.map((c) => (
            <article key={c.id} className="rx-card" style={{ breakInside: "avoid" }} id={c.id}>
              <h2 className="rx-h3" style={{ marginTop: 0 }}>
                {c.title[lang]}
              </h2>
              <p className="rx-field__hint">
                {c.who[lang]} · {t.screen}: <span className="rx-ltr">{c.screen}</span>
              </p>
              <ol>
                {c.steps.map((s) => (
                  <li key={s.en}>{s[lang]}</li>
                ))}
              </ol>
              <p style={{ fontWeight: 700, marginBottom: 4 }}>⛔ {t.never}</p>
              <ul>
                {c.never.map((s) => (
                  <li key={s.en}>{s[lang]}</li>
                ))}
              </ul>
              <p style={{ fontWeight: 700, marginBottom: 4 }}>✅ {t.check}</p>
              <ul>
                {c.check.map((s) => (
                  <li key={s.en}>☐ {s[lang]}</li>
                ))}
              </ul>
              <p>
                <Link href={`/staff/sop?lang=${lang}&card=${c.id}`}>{t.print}</Link>
              </p>
            </article>
          ))}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
