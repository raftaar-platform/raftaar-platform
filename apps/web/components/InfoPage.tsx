import type { ReactNode } from "react";
import { RiderRoad } from "./RiderRoad";
import { SiteFooter, SiteHeader } from "./SiteChrome";

/** Shared shell for the public info pages: a bold bilingual band, then the content. */
export function InfoPage({
  kicker,
  title,
  titleUr,
  lead,
  leadUr,
  children,
}: {
  readonly kicker: string;
  readonly title: string;
  readonly titleUr: string;
  readonly lead: string;
  readonly leadUr: string;
  readonly children: ReactNode;
}) {
  return (
    <>
      <SiteHeader />
      <main>
        <section className="rx-info-band">
          <div className="rx-container rx-info-band__inner">
            <span className="rx-badge">
              <span className="rx-dot" aria-hidden="true" />
              {kicker}
            </span>
            <h1 className="rx-info-band__h">{title}</h1>
            <p className="rx-urdu rx-info-band__ur" lang="ur" dir="rtl">
              {titleUr}
            </p>
            <p className="rx-info-band__lead">{lead}</p>
            <p className="rx-urdu rx-info-band__lead-ur" lang="ur" dir="rtl">
              {leadUr}
            </p>
          </div>
          <RiderRoad />
        </section>
        <div className="rx-container rx-section rx-info">{children}</div>
      </main>
      <SiteFooter />
    </>
  );
}
