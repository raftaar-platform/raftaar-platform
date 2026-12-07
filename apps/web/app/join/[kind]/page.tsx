import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { CONTACT, mailto, whatsapp } from "../../../lib/contact";
import { isJoinKind, JOIN_KINDS, JOIN_TEXT } from "../../../lib/join-text";

export const dynamicParams = false;
export function generateStaticParams() {
  return JOIN_KINDS.map((kind) => ({ kind }));
}

export async function generateMetadata({
  params,
}: {
  readonly params: Promise<{ readonly kind: string }>;
}): Promise<Metadata> {
  const { kind } = await params;
  return isJoinKind(kind) ? { title: JOIN_TEXT.en.kinds[kind].title } : {};
}

/** One way to join (T-125): terms from ADR 0015, requirements, steps and how to apply. */
export default async function JoinKindPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly kind: string }>;
  readonly searchParams: Promise<{ readonly lang?: string | string[] }>;
}) {
  const [{ kind }, sp] = await Promise.all([params, searchParams]);
  if (!isJoinKind(kind)) notFound();
  const lang = sp.lang === "en" ? "en" : "ur";
  const t = JOIN_TEXT[lang];
  const k = t.kinds[kind];
  const other = lang === "ur" ? "en" : "ur";
  const subject = `Application: ${JOIN_TEXT.en.kinds[kind].title}`;
  const message = `Assalam-o-Alaikum, I want to apply: ${JOIN_TEXT.en.kinds[kind].title}. My name: ... City: ...`;
  return (
    <>
      <SiteHeader />
      <main
        className="rx-container rx-section"
        style={{ paddingTop: 24, maxWidth: 760 }}
        lang={lang}
        dir={lang === "ur" ? "rtl" : "ltr"}
      >
        <p style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
          <Link href={`/join?lang=${lang}`}>← {t.back}</Link>
          <Link className="rx-langswitch" lang={other} href={`/join/${kind}?lang=${other}`}>
            {other === "ur" ? "اردو" : "English"}
          </Link>
        </p>
        <h1 className="rx-h2">{k.title}</h1>
        <section className="rx-card" style={{ marginTop: 16 }}>
          <h2 className="rx-h3" style={{ marginTop: 0 }}>
            {t.earn}
          </h2>
          <ul>
            {k.earn.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </section>
        <section className="rx-card" style={{ marginTop: 16 }}>
          <h2 className="rx-h3" style={{ marginTop: 0 }}>
            {t.need}
          </h2>
          <ul>
            {k.need.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
          <h2 className="rx-h3">{t.how}</h2>
          <ol>
            {k.how.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ol>
        </section>
        <section className="rx-card" style={{ marginTop: 16 }}>
          {kind === "rider" ? null : (
            <p className="rx-field__hint" style={{ marginTop: 0 }}>
              {t.soon}
            </p>
          )}
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            {kind === "rider" ? (
              <Link className="rx-btn rx-btn--primary" href={`/apply/rider?lang=${lang}`}>
                {t.applyOnline}
              </Link>
            ) : null}
            {CONTACT.phone ? (
              <a
                className={`rx-btn ${kind === "rider" ? "rx-btn--secondary" : "rx-btn--primary"}`}
                href={whatsapp(message)}
                target="_blank"
                rel="noopener noreferrer"
              >
                {t.apply}
              </a>
            ) : null}
            <a className="rx-btn rx-btn--secondary" href={mailto(subject)}>
              {t.email}
            </a>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
