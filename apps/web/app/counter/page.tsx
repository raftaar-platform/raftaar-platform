import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CounterBooking } from "../../components/counter/CounterBooking";
import { CounterDropoff } from "../../components/counter/CounterDropoff";
import { CounterFee } from "../../components/counter/CounterFee";
import { CounterShell } from "../../components/counter/CounterShell";
import { SiteFooter, SiteHeader } from "../../components/SiteChrome";
import { Banner } from "../../components/ui/Feedback";
import { CASH_TEXT } from "../../lib/hub/cash-desk";
import { COUNTER_TEXT } from "../../lib/counter/counter-text";
import { requireStaffDevice } from "../../lib/staff/staff-auth";
import { supabaseServer } from "../../lib/supabase/server";

export const metadata: Metadata = { title: "Counter", robots: { index: false } };

/** Counter app shell (T-059): outlet, scanner, scale and label printer checks. */
export default async function CounterPage({
  searchParams,
}: {
  readonly searchParams: Promise<{
    readonly lang?: string | string[];
    readonly node?: string | string[];
  }>;
}) {
  const sp = await searchParams;
  const lang = sp.lang === "en" ? "en" : "ur";
  const t = COUNTER_TEXT[lang];
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  await requireStaffDevice(supabase, "/counter");
  const { data } = await supabase.rpc("my_hub_nodes");
  const nodes = (Array.isArray(data) ? data : []) as { id: string; code: string; city: string }[];
  const want = typeof sp.node === "string" ? sp.node : null;
  const node = nodes.find((n) => n.id === want) ?? nodes[0] ?? null;
  const other = lang === "ur" ? "en" : "ur";
  const [{ data: nodeRow }, { data: cityData }] = await Promise.all([
    node
      ? supabase.from("nodes").select("city_id").eq("id", node.id).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.from("cities").select("id, name").eq("country_code", "PK").order("name"),
  ]);
  const nodeCity = (nodeRow as { city_id?: string } | null)?.city_id ?? null;
  const cities = (cityData ?? []) as { id: string; name: string }[];

  return (
    <>
      <SiteHeader />
      <main
        className="rx-container rx-section rx-counter"
        style={{ paddingTop: 24 }}
        lang={lang}
        dir={lang === "ur" ? "rtl" : "ltr"}
      >
        <p style={{ textAlign: "end" }}>
          <Link
            className="rx-langswitch"
            lang={other}
            href={`/counter?lang=${other}${node ? `&node=${node.id}` : ""}`}
          >
            {other === "ur" ? "اردو" : "English"}
          </Link>
        </p>
        <h1 className="rx-h2">{t.title}</h1>
        {node ? (
          <>
            {nodes.length > 1 ? (
              <nav className="rx-counter__nodes" aria-label={t.outlet}>
                {nodes.map((n) => (
                  <Link
                    key={n.id}
                    href={`/counter?lang=${lang}&node=${n.id}`}
                    className={`rx-btn ${n.id === node.id ? "rx-btn--primary" : "rx-btn--secondary"}`}
                  >
                    {n.code}
                  </Link>
                ))}
              </nav>
            ) : null}
            <p className="rx-field__hint">
              {t.outlet}:{" "}
              <strong className="rx-ltr" dir="ltr">
                {node.code}
              </strong>{" "}
              · {node.city} ·{" "}
              <Link href={`/cash?lang=${lang}&node=${node.id}`}>{CASH_TEXT[lang].title}</Link>
            </p>
            <CounterShell lang={lang} />
            <CounterBooking
              lang={lang}
              node={node.id}
              nodeCity={nodeCity}
              cities={cities}
              bookingKey={crypto.randomUUID()}
            />
            <CounterFee lang={lang} node={node.id} />
            <CounterDropoff lang={lang} node={node.id} />
          </>
        ) : (
          <Banner tone="warning">{t.noOutlet}</Banner>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
