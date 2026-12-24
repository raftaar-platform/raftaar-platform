import type { Metadata } from "next";
import { ComplaintThread } from "../../../components/ComplaintThread";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { SellerNav } from "../../../components/seller/SellerNav";
import { shortDate } from "../../../lib/seller/cod-summary";
import { parseComplaints } from "../../../lib/public/complaints";
import { COMPLAINTS_TEXT } from "../../../lib/public/complaints-text";

export const metadata: Metadata = { title: "Complaints (sample)", robots: { index: false } };

/** Obviously fake complaints: the gallery shows the layout only. */
const SAMPLE = parseComplaints(
  [
    {
      id: "d2",
      ref: "RXC-000002",
      category: "DAMAGED",
      description: "Buyer says the box arrived crushed. Photo sent on WhatsApp.",
      status: "UNDER_REVIEW",
      created_at: "2026-12-02T10:00:00Z",
      parcels: { awb: "REPK4829135708" },
      dispute_notes: [
        {
          id: 1,
          author_id: "team",
          note: "Thank you. We are checking the hub photos.",
          created_at: "2026-12-02T11:00:00Z",
        },
      ],
    },
    {
      id: "d1",
      ref: "RXC-000001",
      category: "LATE",
      description: "Parcel took 6 days to Rawalpindi.",
      status: "RESOLVED",
      outcome: "PARTIAL",
      resolution_note:
        "Delay confirmed at our hub. Half of the delivery fee will be returned in your next payout.",
      created_at: "2026-11-30T10:00:00Z",
      parcels: { awb: "REPK7310264952" },
      dispute_notes: [],
    },
  ],
  "me",
);

export default async function ComplaintsSample({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly lang?: string | string[] }>;
}) {
  const { lang: q } = await searchParams;
  const lang = q === "ur" ? "ur" : "en";
  const t = COMPLAINTS_TEXT[lang];
  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32 }}>
        <div className="rx-dash" lang={lang} dir={lang === "ur" ? "rtl" : "ltr"}>
          <SellerNav lang={lang} active="complaints" />
          <div className="rx-dash__main rx-settings">
            <h1 className="rx-h2" style={{ marginTop: 0 }}>
              {t.title}
            </h1>
            {SAMPLE.map((c) => (
              <ComplaintThread
                key={c.id}
                c={c}
                showSeller={false}
                when={(iso) => shortDate(iso, lang)}
                labels={{
                  category: t.categories[c.category],
                  status: t.status[c.status],
                  you: t.you,
                  team: t.team,
                  decision: t.decision,
                  ...(c.outcome ? { outcome: t.outcomes[c.outcome] } : {}),
                }}
              />
            ))}
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
