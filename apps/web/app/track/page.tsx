import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "../../components/SiteChrome";
import { Banner } from "../../components/ui/Feedback";
import { TrackForm } from "../../components/ui/TrackForm";
import { AWB_MESSAGES, checkAwb } from "../../lib/awb-input";

export const metadata: Metadata = { title: "Track your parcel" };

interface TrackPageProps {
  readonly searchParams: Promise<{ readonly awb?: string | string[] }>;
}

export default async function TrackPage({ searchParams }: TrackPageProps) {
  const params = await searchParams;
  const raw = Array.isArray(params.awb) ? (params.awb[0] ?? "") : (params.awb ?? "");
  const asked = raw.length > 0;
  const result = checkAwb(raw);

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ maxWidth: 760 }}>
        <h1 className="rx-h2">Track your parcel</h1>
        <p className="rx-lead" style={{ marginBottom: 24 }}>
          Enter the 14-character tracking number from your booking email or the parcel label.
        </p>
        <TrackForm defaultValue={result.ok ? result.awb : raw.slice(0, 14)} />
        <div style={{ marginTop: 24 }}>
          {asked && !result.ok ? (
            <Banner tone="danger">{AWB_MESSAGES[result.reason]}</Banner>
          ) : null}
          {result.ok ? (
            <Banner tone="info">
              <strong>{result.awb}</strong> is a valid Raftaar tracking number. Live tracking opens
              with our pilot launch; until then, updates for this parcel arrive by email.
            </Banner>
          ) : null}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
