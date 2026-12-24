import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PrintButton } from "../../../../components/labels/PrintButton";
import {
  DROPOFF_TEXT,
  dropoffLabel,
  parseDropoffNo,
  parseDropoffReceipt,
} from "../../../../lib/counter/counter-dropoff";
import { supabaseServer } from "../../../../lib/supabase/server";

export const metadata: Metadata = { title: "Drop-off receipt", robots: { index: false } };

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-PK", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Karachi",
  });

/** Printable drop-off receipt (T-061). Readable by the outlet's staff and the seller's own people. */
export default async function DropoffReceiptPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly receipt: string }>;
  readonly searchParams: Promise<{ readonly lang?: string | string[] }>;
}) {
  const { receipt } = await params;
  const { lang: q } = await searchParams;
  const lang = q === "en" ? "en" : "ur";
  const t = DROPOFF_TEXT[lang];
  const no = parseDropoffNo(receipt);
  if (no === null) notFound();
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data, error } = await supabase.rpc("dropoff_receipt", { p_receipt_no: no });
  const r = error ? null : parseDropoffReceipt(data);
  if (!r) notFound();
  return (
    <main className="rx-labels">
      <div className="rx-labels__bar" lang={lang} dir={lang === "ur" ? "rtl" : "ltr"}>
        <h1 className="rx-h3" style={{ margin: 0 }}>
          {t.receipt}
        </h1>
        <div className="rx-labels__actions">
          <PrintButton>{t.print}</PrintButton>
          <Link href={`/counter?lang=${lang}`} className="rx-btn rx-btn--secondary">
            {t.back}
          </Link>
        </div>
      </div>
      <div className="rx-labels__pages">
        <article className="rx-label" aria-label={`${t.receipt} ${dropoffLabel(r.receiptNo)}`}>
          <header className="rx-label__top">
            <strong className="rx-label__brand">RAFTAAR EXPRESS</strong>
            <span className="rx-label__service">DROP-OFF</span>
          </header>
          <dl className="rx-receipt__dl">
            <dt>Receipt</dt>
            <dd>
              <strong>{dropoffLabel(r.receiptNo)}</strong>
            </dd>
            <dt>Date</dt>
            <dd>{when(r.at)}</dd>
            <dt>Seller</dt>
            <dd>{r.seller}</dd>
            <dt>Outlet</dt>
            <dd>
              {r.node} · {r.city}
            </dd>
            <dt>Received by</dt>
            <dd>{r.takenBy}</dd>
            <dt>Parcels</dt>
            <dd>
              <strong>{r.awbs.length}</strong>
            </dd>
          </dl>
          <ol className="rx-receipt__awbs">
            {r.awbs.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ol>
          <p className="rx-receipt__note">
            Charged on delivery as per the seller account. raftaarexpress.pk · 0317 6468573
          </p>
        </article>
      </div>
    </main>
  );
}
