import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "../../components/SiteChrome";
import { pageMeta } from "../../lib/public/seo";
import { supabaseServer } from "../../lib/supabase/server";

export const metadata: Metadata = pageMeta("/status", "System status");
export const dynamic = "force-dynamic";

const AREAS = ["database", "website", "tracking_updates", "emails", "seller_payouts"] as const;
const TEXT = {
  en: {
    title: "System status",
    lead: "Live health of Raftaar Express, checked every 5 minutes.",
    ok: "Working",
    slow: "Slower than normal",
    down: "Not reachable",
    all: "All systems working.",
    some: "Some services are slower than normal. Your parcels and money are safe; we are on it.",
    checked: "Last checked",
    help: "Need help? Contact us",
    names: {
      database: "Bookings and accounts",
      website: "Website and apps",
      tracking_updates: "Tracking updates",
      emails: "Email messages",
      seller_payouts: "Seller payouts",
    },
  },
  ur: {
    title: "سسٹم کی صورتحال",
    lead: "رفتار ایکسپریس کی لائیو صورتحال، ہر 5 منٹ بعد جانچ۔",
    ok: "ٹھیک چل رہا ہے",
    slow: "معمول سے سست",
    down: "رابطہ نہیں ہو رہا",
    all: "تمام سسٹم ٹھیک چل رہے ہیں۔",
    some: "کچھ سروسز معمول سے سست ہیں۔ آپ کے پارسل اور رقم محفوظ ہیں، ہم اس پر کام کر رہے ہیں۔",
    checked: "آخری جانچ",
    help: "مدد چاہیے؟ ہم سے رابطہ کریں",
    names: {
      database: "بکنگ اور اکاؤنٹس",
      website: "ویب سائٹ اور ایپس",
      tracking_updates: "ٹریکنگ اپڈیٹس",
      emails: "ای میل پیغامات",
      seller_payouts: "سیلر ادائیگیاں",
    },
  },
} as const;

/** Public status page (T-150). Up or slow per area; no numbers. */
export default async function StatusPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly lang?: string | string[] }>;
}) {
  const sp = await searchParams;
  const lang = sp.lang === "en" ? "en" : "ur";
  const other = lang === "ur" ? "en" : "ur";
  const t = TEXT[lang];
  let status: Record<string, unknown> | null = null;
  try {
    const supabase = await supabaseServer();
    const { data, error } = await supabase.rpc("system_status");
    status = error ? null : (data as Record<string, unknown>);
  } catch {
    status = null;
  }
  const state = (a: string) => (status === null ? "down" : status[a] === false ? "slow" : "ok");
  const allOk = AREAS.every((a) => state(a) === "ok");
  const checked = typeof status?.checked_at === "string" ? new Date(status.checked_at) : new Date();
  return (
    <>
      <SiteHeader />
      <main
        className="rx-container rx-section"
        style={{ paddingTop: 24, maxWidth: 720 }}
        lang={lang}
        dir={lang === "ur" ? "rtl" : "ltr"}
      >
        <p style={{ display: "flex", justifyContent: "flex-end" }}>
          <Link className="rx-langswitch" lang={other} href={`/status?lang=${other}`}>
            {other === "ur" ? "اردو" : "English"}
          </Link>
        </p>
        <h1 className="rx-h2">{t.title}</h1>
        <p className="rx-lead">{t.lead}</p>
        <p className="rx-card" role="status" style={{ fontWeight: 600 }}>
          {allOk ? "✅ " + t.all : "⚠️ " + t.some}
        </p>
        <ul className="rx-crates__list">
          {AREAS.map((a) => {
            const s = state(a);
            return (
              <li
                key={a}
                className="rx-crates__crate"
                style={{ display: "flex", justifyContent: "space-between" }}
              >
                <span>{t.names[a]}</span>
                <span className="rx-chip">
                  {s === "ok" ? "🟢 " + t.ok : s === "slow" ? "🟠 " + t.slow : "🔴 " + t.down}
                </span>
              </li>
            );
          })}
        </ul>
        <p className="rx-field__hint">
          {t.checked}:{" "}
          {checked.toLocaleString(lang === "ur" ? "ur-PK" : "en-PK", { timeZone: "Asia/Karachi" })}
        </p>
        <p>
          <Link href="/contact">{t.help}</Link>
        </p>
      </main>
      <SiteFooter />
    </>
  );
}
