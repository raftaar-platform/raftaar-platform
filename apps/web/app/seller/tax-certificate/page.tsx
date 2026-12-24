import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";

import { supabaseServer } from "../../../lib/supabase/server";
import { rs } from "../../../lib/shared/format";

export const metadata: Metadata = { title: "Tax deduction certificate", robots: { index: false } };
export const dynamic = "force-dynamic";

interface Cert {
  result: string;
  seller: {
    business_name: string;
    seller_ref: string;
    ntn: string | null;
    strn: string | null;
    atl_status: string;
  };
  from: string;
  to: string;
  totals: Record<string, { base_minor: number; amount_minor: number; parcels: number }>;
  lines: {
    awb: string;
    date: string;
    kind: string;
    base_minor: number;
    rate_bps: number;
    amount_minor: number;
  }[];
  deposits: {
    kind: string;
    cpr: string;
    deposited_on: string;
    period_from: string;
    period_to: string;
  }[];
}

const KIND: Record<string, string> = {
  income_tax: "Income tax (section 6A, Income Tax Ordinance 2001)",
  sales_tax: "Sales tax (Eleventh Schedule, Sales Tax Act 1990)",
};
const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Pakistan tax year (1 July – 30 June) that contains today, up to today. */
function taxYearToDate(): [string, string] {
  const now = new Date(Date.now() + 5 * 3600_000);
  const y = now.getUTCMonth() >= 6 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  return [`${y}-07-01`, iso(now)];
}

/** Printable certificate of tax withheld from the seller's COD (follow-up to ADR 0033). */
export default async function TaxCertificatePage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/seller/tax-certificate");
  const sp = await searchParams;
  const [dFrom, dTo] = taxYearToDate();
  const ok = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
  const from = ok(sp.from) ? sp.from : dFrom;
  const to = ok(sp.to) ? sp.to : dTo;
  const { data, error } = await supabase.rpc("my_tax_certificate", { p_from: from, p_to: to });
  if (error) redirect("/seller/onboarding");
  const c = data as Cert;
  const total = Object.values(c.totals ?? {}).reduce((a, t) => a + Number(t.amount_minor), 0);
  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 24, maxWidth: 900 }}>
        <p>
          <Link href="/seller/payouts">← COD and payouts</Link>
        </p>
        <form method="get" style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "end" }}>
          <label>
            From <input className="rx-input" type="date" name="from" defaultValue={from} />
          </label>
          <label>
            To <input className="rx-input" type="date" name="to" defaultValue={to} />
          </label>
          <button type="submit" className="rx-btn rx-btn--secondary">
            Show
          </button>
        </form>
        <p className="rx-urdu" lang="ur" dir="rtl">
          یہ سرٹیفکیٹ بتاتا ہے کہ آپ کے COD سے کتنا ٹیکس کاٹ کر FBR میں جمع کرایا گیا۔ اپنے انکم
          ٹیکس ریٹرن میں یہ رقم ایڈجسٹ کرانے کے لیے اسے پرنٹ کریں یا PDF کے طور پر محفوظ کریں۔
        </p>

        {c.result !== "ok" ? (
          <p className="rx-field__hint">
            Choose a period of up to one year, with the end after the start.
          </p>
        ) : (
          <article className="rx-card" style={{ marginTop: 16 }}>
            <h1 className="rx-h2" style={{ marginTop: 0 }}>
              Certificate of tax withheld from cash on delivery
            </h1>
            <p>
              Withholding agent: <strong>Raftaar Express</strong>, raftaarexpress.pk
              <br />
              Period: {c.from} to {c.to}
            </p>
            <p>
              Seller: <strong>{c.seller.business_name}</strong> ({c.seller.seller_ref})
              <br />
              NTN: {c.seller.ntn ?? "not given"} · STRN: {c.seller.strn ?? "not given"} · Active
              Taxpayers List:{" "}
              {c.seller.atl_status === "ACTIVE"
                ? "yes"
                : c.seller.atl_status === "NOT_ACTIVE"
                  ? "no"
                  : "not checked"}
            </p>

            <h2 className="rx-h3">Totals</h2>
            <div className="rx-table-wrap">
              <table className="rx-table">
                <thead>
                  <tr>
                    <th>Tax</th>
                    <th>Parcels</th>
                    <th>COD amount</th>
                    <th>Tax withheld</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(c.totals).map(([k, t]) => (
                    <tr key={k}>
                      <td>{KIND[k] ?? k}</td>
                      <td>{t.parcels}</td>
                      <td>{rs(Number(t.base_minor))}</td>
                      <td>{rs(Number(t.amount_minor))}</td>
                    </tr>
                  ))}
                  <tr>
                    <td colSpan={3}>
                      <strong>Total withheld</strong>
                    </td>
                    <td>
                      <strong>{rs(total)}</strong>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <h2 className="rx-h3">Deposited with FBR</h2>
            {c.deposits.length ? (
              <ul>
                {c.deposits.map((d) => (
                  <li key={d.cpr}>
                    {KIND[d.kind]?.split(" (")[0] ?? d.kind}: CPR{" "}
                    <span className="rx-ltr">{d.cpr}</span>, deposited {d.deposited_on} (for{" "}
                    {d.period_from} to {d.period_to})
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rx-field__hint">
                Deposit receipts for this period are not recorded yet. Tax is deposited monthly;
                check again after the 15th of next month.
              </p>
            )}

            <h2 className="rx-h3">Parcels ({c.lines.length})</h2>
            <div className="rx-table-wrap">
              <table className="rx-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Tracking</th>
                    <th>Tax</th>
                    <th>COD</th>
                    <th>Rate</th>
                    <th>Withheld</th>
                  </tr>
                </thead>
                <tbody>
                  {c.lines.map((l) => (
                    <tr key={`${l.awb}-${l.kind}`}>
                      <td>{l.date}</td>
                      <td className="rx-ltr">{l.awb}</td>
                      <td>{l.kind === "income_tax" ? "Income tax" : "Sales tax"}</td>
                      <td>{rs(Number(l.base_minor))}</td>
                      <td>{(l.rate_bps / 100).toFixed(1)}%</td>
                      <td>{rs(Number(l.amount_minor))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="rx-field__hint">
              Generated from Raftaar Express records on {iso(new Date())}. Rates are set by law:
              income tax 2% for sellers on the Active Taxpayers List and 4% for others; sales tax
              2%. Print this page or save it as PDF from your browser.
            </p>
          </article>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
