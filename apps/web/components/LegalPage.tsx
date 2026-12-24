import type { LegalDoc } from "../lib/public/legal";
import { SiteFooter, SiteHeader } from "./SiteChrome";

/** Shared layout for the privacy policy and terms of service. */
export function LegalPage({ doc }: { readonly doc: LegalDoc }) {
  return (
    <>
      <SiteHeader />
      <main className="rx-legal rx-container">
        <h1>{doc.title}</h1>
        <p className="rx-legal__summary">{doc.summary}</p>
        <p className="rx-legal__updated">Last updated: {doc.updated}</p>
        {doc.sections.map((s) => (
          <section key={s.heading}>
            <h2>{s.heading}</h2>
            {s.paragraphs.map((p) => (
              <p key={p}>{p}</p>
            ))}
          </section>
        ))}
      </main>
      <SiteFooter />
    </>
  );
}
