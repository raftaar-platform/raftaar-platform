import type { Metadata } from "next";
import Link from "next/link";
import { LOAD_TEXT } from "../../lib/hub/load-bus";
import { notFound, redirect } from "next/navigation";
import { requireStaffDevice } from "../../lib/staff/staff-auth";
import { HubDesk } from "../../components/hub/HubDesk";
import { CASH_TEXT } from "../../lib/hub/cash-desk";
import { SiteFooter, SiteHeader } from "../../components/SiteChrome";
import { Banner } from "../../components/ui/Feedback";
import { parseBoard } from "../../lib/hub/hub";
import { HUB_TEXT } from "../../lib/hub/hub-text";
import { hubMode, showsDesk, workflowsFor } from "../../lib/hub/hub-mode";
import { parseRooms, parseZones } from "../../lib/hub/hub-sort";
import { supabaseServer } from "../../lib/supabase/server";

export const metadata: Metadata = { title: "Hub", robots: { index: false } };

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Hub desk (T-111) for hub staff, counter agents and admins: receive, then dispatch to riders. */
export default async function HubPage({ searchParams }: { readonly searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const lang = one(sp.lang) === "en" ? "en" : "ur";
  const t = HUB_TEXT[lang];
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  await requireStaffDevice(supabase, "/hub");
  const { data: nodes } = await supabase.rpc("my_hub_nodes");
  const list = (nodes ?? []) as { id: string; code: string; city: string; type?: string }[];
  const chosen = list.find((n) => n.id === one(sp.node)) ?? list[0];
  const other = lang === "ur" ? "en" : "ur";

  // Not hub staff (T-168): the page does not exist for them.
  if (!chosen) notFound();

  const mode = hubMode(chosen.type);
  const flows = workflowsFor(mode);
  const { data } = showsDesk(mode)
    ? await supabase.rpc("hub_board", { p_node: chosen.id })
    : { data: null };
  const board = parseBoard(data);
  const [{ data: zoneRows }, { data: roomRows }] = showsDesk(mode)
    ? await Promise.all([
        supabase
          .from("delivery_zones")
          .select("id, name, keywords, usual_rider_id")
          .eq("node_id", chosen.id)
          .eq("active", true)
          .order("sort_order")
          .order("name"),
        supabase.rpc("hub_rider_room", { p_node: chosen.id }),
      ])
    : [{ data: null }, { data: null }];

  return (
    <>
      <SiteHeader />
      <main
        className="rx-container rx-section"
        style={{ paddingTop: 32 }}
        lang={lang}
        dir={lang === "ur" ? "rtl" : "ltr"}
      >
        <div className="rx-book__head">
          <h1 className="rx-h2" style={{ margin: 0 }}>
            {t.title}: <span className="rx-ltr">{chosen.code}</span> · {chosen.city}
          </h1>
          <Link
            className="rx-langswitch"
            lang={other}
            href={`/hub?lang=${other}&node=${chosen.id}`}
          >
            {other === "ur" ? "اردو" : "English"}
          </Link>
        </div>
        {list.length > 1 ? (
          <nav className="rx-tabs rx-plist__tabs" aria-label={t.hub}>
            {list.map((n) => (
              <Link
                key={n.id}
                href={`/hub?lang=${lang}&node=${n.id}`}
                className={`rx-tab${n.id === chosen.id ? " is-active" : ""}`}
                aria-current={n.id === chosen.id ? "page" : undefined}
              >
                {n.code}
              </Link>
            ))}
          </nav>
        ) : null}
        <p className="rx-hub__mode">
          <span className="rx-chip rx-chip--progress">{t.modes[mode]}</span>
        </p>
        {mode !== "counter" ? (
          <p className="rx-loadbus__cta">
            <Link
              className="rx-btn rx-btn--primary rx-btn--lg"
              href={`/hub/load?lang=${lang}&node=${chosen.id}`}
            >
              {LOAD_TEXT[lang].title}
            </Link>
            <span className="rx-field__hint">{LOAD_TEXT[lang].intro}</span>
          </p>
        ) : null}
        <ul className="rx-hub__flows" aria-label={t.modes[mode]}>
          {flows.map((f) => (
            <li key={f.id} className={`rx-hub__flow${f.ready ? "" : " is-soon"}`}>
              {f.id === "cash" ? (
                <>
                  <Link href={`/cash?lang=${lang}&node=${chosen.id}`}>{CASH_TEXT[lang].title}</Link>
                  {" · "}
                  <Link href="/admin/wallets">
                    {lang === "ur" ? "رائیڈر والیٹ" : "Rider wallets"}
                  </Link>
                </>
              ) : f.id === "crate" ? (
                <Link href={`/hub/crates?lang=${lang}&node=${chosen.id}`}>{t.flows.crate}</Link>
              ) : f.id === "collect" ? (
                <Link href={`/hub/collect?lang=${lang}&node=${chosen.id}`}>{t.flows.collect}</Link>
              ) : f.id === "count" ? (
                <Link href={`/hub/count?lang=${lang}&node=${chosen.id}`}>{t.flows.count}</Link>
              ) : f.id === "returns" ? (
                <Link href={`/hub/returns?lang=${lang}&node=${chosen.id}`}>{t.flows.returns}</Link>
              ) : f.id === "zones" ? (
                <Link href={`/hub/zones?lang=${lang}&node=${chosen.id}`}>{t.flows.zones}</Link>
              ) : f.id === "incidents" ? (
                <Link href={`/hub/incidents?lang=${lang}&node=${chosen.id}`}>
                  {t.flows.incidents}
                </Link>
              ) : f.id === "manifest" ? (
                <Link href={`/hub/manifests?lang=${lang}&node=${chosen.id}`}>
                  {t.flows.manifest}
                </Link>
              ) : f.id === "counter" ? (
                <Link href={`/counter?lang=${lang}`}>{t.flows.counter}</Link>
              ) : (
                <span>{t.flows[f.id]}</span>
              )}
              {f.ready ? null : <small>{t.coming(f.task ?? "")}</small>}
            </li>
          ))}
        </ul>
        {mode === "counter" ? (
          <Banner tone="info">{t.counterHint}</Banner>
        ) : (
          <HubDesk
            key={chosen.id}
            lang={lang}
            board={board}
            canDispatch={mode !== "gateway"}
            zones={parseZones(zoneRows)}
            rooms={parseRooms(roomRows)}
          />
        )}
      </main>
      <SiteFooter />
    </>
  );
}
