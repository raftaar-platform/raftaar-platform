import type { Metadata } from "next";
import Link from "next/link";
import { LoadBus } from "../../../components/hub/LoadBus";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { openHubPage } from "../../../lib/hub/hub-page";
import {
  LOAD_TEXT,
  type LoadCrate,
  type LoadManifest,
  type LoadRoute,
} from "../../../lib/hub/load-bus";

export const metadata: Metadata = { title: "Load the bus", robots: { index: false } };

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

interface DbCorridor {
  id: string;
  destination_node_id: string;
  nodes: { code: string } | null;
  transport_operators: { name: string } | null;
}
interface DbCrate {
  id: string;
  code: string;
  status: "OPEN" | "SEALED";
  seal_number: string | null;
  destination_node_id: string;
  crate_parcels: { count: number }[] | null;
  manifest_crates: unknown[] | null;
}
type Handover = { confirmed_at: string | null; conductor_name: string | null };
interface DbManifest {
  id: string;
  code: string;
  status: "DRAFT" | "LOCKED";
  corridor_id: string;
  vehicle_number: string;
  manifest_crates: { count: number }[] | null;
  manifest_handovers: Handover | Handover[] | null;
}

/** Guided "Load the bus" (T-547): crates → seal → manifest → conductor link for one route. */
export default async function LoadBusPage({
  searchParams,
}: {
  readonly searchParams: Promise<SP>;
}) {
  const sp = await searchParams;
  const lang = one(sp.lang) === "en" ? "en" : "ur";
  const t = LOAD_TEXT[lang];
  const { supabase, chosen } = await openHubPage("/hub/load", sp.node);

  const { data: corr } = await supabase
    .from("corridors")
    .select(
      "id, destination_node_id, nodes!corridors_destination_node_id_fkey(code), transport_operators(name)",
    )
    .eq("origin_node_id", chosen.id)
    .eq("active", true);
  const corridors = (corr ?? []) as unknown as DbCorridor[];
  const ids = corridors.map((c) => c.id);

  const [{ data: crates }, { data: mans }] = await Promise.all([
    supabase
      .from("crates")
      .select(
        "id, code, status, seal_number, destination_node_id, crate_parcels(count), manifest_crates(manifest_id)",
      )
      .eq("origin_node_id", chosen.id)
      .in("status", ["OPEN", "SEALED"])
      .order("created_at", { ascending: false })
      .limit(100),
    ids.length
      ? supabase
          .from("manifests")
          .select(
            "id, code, status, corridor_id, vehicle_number, manifest_crates(count), manifest_handovers(confirmed_at, conductor_name)",
          )
          .in("corridor_id", ids)
          .in("status", ["DRAFT", "LOCKED"])
          .order("created_at", { ascending: false })
          .limit(40)
      : Promise.resolve({ data: [] }),
  ]);

  const crateRows = (crates ?? []) as DbCrate[];
  const manRows = (mans ?? []) as unknown as DbManifest[];
  const routes: LoadRoute[] = corridors.map((c) => ({
    corridor: c.id,
    destination: c.destination_node_id,
    label: `${chosen.code} → ${c.nodes?.code ?? "?"}${c.transport_operators ? ` · ${c.transport_operators.name}` : ""}`,
    crates: crateRows
      .filter((x) => x.destination_node_id === c.destination_node_id && !x.manifest_crates?.length)
      .map((x): LoadCrate => ({
        id: x.id,
        code: x.code,
        status: x.status,
        seal: x.seal_number,
        parcels: x.crate_parcels?.[0]?.count ?? 0,
      })),
    manifests: manRows
      .filter((m) => m.corridor_id === c.id)
      .map((m): LoadManifest => {
        const h = Array.isArray(m.manifest_handovers)
          ? m.manifest_handovers[0]
          : m.manifest_handovers;
        return {
          id: m.id,
          code: m.code,
          vehicle: m.vehicle_number,
          status: m.status,
          crates: m.manifest_crates?.[0]?.count ?? 0,
          conductor: h?.confirmed_at ? (h.conductor_name ?? "—") : null,
        };
      }),
  }));
  const other = lang === "ur" ? "en" : "ur";

  return (
    <>
      <SiteHeader />
      <main
        className="rx-container rx-section"
        style={{ paddingTop: 32, maxWidth: 760 }}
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
            href={`/hub/load?lang=${other}&node=${chosen.id}`}
          >
            {other === "ur" ? "اردو" : "English"}
          </Link>
        </div>
        <p>
          <Link href={`/hub?lang=${lang}&node=${chosen.id}`}>{t.back}</Link>
        </p>
        <p className="rx-muted">{t.intro}</p>
        <LoadBus key={chosen.id} lang={lang} node={chosen.id} routes={routes} />
        <p className="rx-loadbus__more">
          {t.fullDesks}:{" "}
          <Link href={`/hub/crates?lang=${lang}&node=${chosen.id}`}>
            {lang === "ur" ? "کریٹ اور سیل" : "Crates and seals"}
          </Link>
          {" · "}
          <Link href={`/hub/manifests?lang=${lang}&node=${chosen.id}`}>
            {lang === "ur" ? "بس مینی فیسٹ" : "Bus manifests"}
          </Link>
        </p>
      </main>
      <SiteFooter />
    </>
  );
}
