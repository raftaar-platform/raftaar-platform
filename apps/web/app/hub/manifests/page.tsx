import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  type Corridor,
  type ContractOption,
  ManifestDesk,
  type ManifestRow,
  type SealedCrate,
} from "../../../components/hub/ManifestDesk";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { MANIFEST_TEXT } from "../../../lib/hub/manifests";
import { requireStaffDevice } from "../../../lib/staff/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";

export const metadata: Metadata = { title: "Bus manifests", robots: { index: false } };

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

interface DbManifest {
  id: string;
  code: string;
  status: string;
  corridor_id: string;
  vehicle_number: string;
  driver_name: string | null;
  bilty_number: string | null;
  carrier_contracts: { type: string; transport_operators: { name: string } | null } | null;
  manifest_crates: { crates: { code: string; seal_number: string | null } | null }[] | null;
  manifest_handovers:
    | { confirmed_at: string | null; conductor_name: string | null }
    | { confirmed_at: string | null; conductor_name: string | null }[]
    | null;
}

/** Bus manifest desk (T-132): build a manifest from sealed crates, lock it when the bus leaves. */
export default async function ManifestsPage({
  searchParams,
}: {
  readonly searchParams: Promise<SP>;
}) {
  const sp = await searchParams;
  const lang = one(sp.lang) === "en" ? "en" : "ur";
  const t = MANIFEST_TEXT[lang];
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  await requireStaffDevice(supabase, "/hub/manifests");

  const { data: nodes } = await supabase.rpc("my_hub_nodes");
  const mine = (nodes ?? []) as { id: string; code: string; city: string }[];
  const chosen = mine.find((n) => n.id === one(sp.node)) ?? mine[0];
  // Not hub staff (T-168): the page does not exist for them.
  if (!chosen) notFound();

  const { data: corr } = await supabase
    .from("corridors")
    .select(
      "id, destination_node_id, active, nodes!corridors_destination_node_id_fkey(code), transport_operators(name)",
    )
    .eq("origin_node_id", chosen.id)
    .eq("active", true);
  const corridorRows = (corr ?? []) as unknown as {
    id: string;
    destination_node_id: string;
    nodes: { code: string } | null;
    transport_operators: { name: string } | null;
  }[];
  const ids = corridorRows.map((c) => c.id);
  const label = new Map(
    corridorRows.map((c) => [
      c.id,
      `${chosen.code} → ${c.nodes?.code ?? "?"}${c.transport_operators ? ` · ${c.transport_operators.name}` : ""}`,
    ]),
  );
  const destOf = new Map(corridorRows.map((c) => [c.destination_node_id, c.id]));

  const [{ data: crates }, { data: mans }] = await Promise.all([
    supabase
      .from("crates")
      .select("id, code, seal_number, destination_node_id, manifest_crates(manifest_id)")
      .eq("origin_node_id", chosen.id)
      .eq("status", "SEALED"),
    ids.length
      ? supabase
          .from("manifests")
          .select(
            "id, code, status, corridor_id, vehicle_number, driver_name, trip_amount_minor, bilty_number, carrier_contracts(type, transport_operators(name)), manifest_crates(crates(code, seal_number)), manifest_handovers(confirmed_at, conductor_name)",
          )
          .in("corridor_id", ids)
          .in("status", ["DRAFT", "LOCKED"])
          .order("created_at", { ascending: false })
          .limit(50)
      : Promise.resolve({ data: [] }),
  ]);

  const sealed: SealedCrate[] = (
    (crates ?? []) as {
      id: string;
      code: string;
      seal_number: string | null;
      destination_node_id: string;
      manifest_crates: unknown[] | null;
    }[]
  )
    .filter((c) => !c.manifest_crates?.length && destOf.has(c.destination_node_id))
    .map((c) => ({
      id: c.id,
      code: c.code,
      seal: c.seal_number ?? "",
      corridor: destOf.get(c.destination_node_id) ?? "",
    }));
  const toRow = (m: DbManifest): ManifestRow => ({
    id: m.id,
    code: m.code,
    corridor: m.corridor_id,
    route: label.get(m.corridor_id) ?? "",
    vehicle: m.vehicle_number,
    driver: m.driver_name ?? "",
    crates: (m.manifest_crates ?? [])
      .map((x) => x.crates)
      .filter((c): c is { code: string; seal_number: string | null } => Boolean(c))
      .map((c) => ({ code: c.code, seal: c.seal_number ?? "" })),
    bilty: m.bilty_number ?? null,
    carrier: m.carrier_contracts
      ? `${m.carrier_contracts.transport_operators?.name ?? ""} · ${m.carrier_contracts.type}`
      : null,
    conductor: (() => {
      const h = Array.isArray(m.manifest_handovers)
        ? m.manifest_handovers[0]
        : m.manifest_handovers;
      return h?.confirmed_at ? (h.conductor_name ?? "—") : null;
    })(),
  });
  const all = (mans ?? []) as unknown as DbManifest[];
  const corridors: Corridor[] = corridorRows.map((c) => ({
    id: c.id,
    label: label.get(c.id) ?? c.id,
  }));
  const { data: cons } = await supabase
    .from("carrier_contracts")
    .select(
      "id, type, corridor_id, monthly_rent_minor, box_rate_minor, terms, transport_operators(name)",
    )
    .eq("status", "ACTIVE");
  const contracts: ContractOption[] = (
    (cons ?? []) as unknown as {
      id: string;
      type: string;
      corridor_id: string | null;
      box_rate_minor: number | null;
      terms: string | null;
      transport_operators: { name: string } | null;
    }[]
  )
    .filter((c) => !c.corridor_id || ids.includes(c.corridor_id))
    .map((c) => ({
      id: c.id,
      corridor: c.corridor_id,
      perTrip: c.type === "PER_TRIP",
      label: `${c.transport_operators?.name ?? "?"} · ${c.type === "PER_BOX" ? `Rs ${(c.box_rate_minor ?? 0) / 100}/crate` : c.type === "MONTHLY_HOLD" ? "monthly hold" : "per trip"}${c.terms ? ` · ${c.terms}` : ""}`,
    }));
  const other = lang === "ur" ? "en" : "ur";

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
            href={`/hub/manifests?lang=${other}&node=${chosen.id}`}
          >
            {other === "ur" ? "اردو" : "English"}
          </Link>
        </div>
        <p>
          <Link href={`/hub?lang=${lang}&node=${chosen.id}`}>{t.back}</Link>
          {" · "}
          <Link href={`/hub/loads?node=${chosen.id}`}>
            {lang === "ur" ? "ٹرک / وین لوڈ بورڈ" : "Truck / van load board"}
          </Link>
        </p>
        <ManifestDesk
          key={chosen.id}
          lang={lang}
          corridors={corridors}
          sealed={sealed}
          drafts={all.filter((m) => m.status === "DRAFT").map(toRow)}
          departed={all.filter((m) => m.status === "LOCKED").map(toRow)}
          contracts={contracts}
        />
      </main>
      <SiteFooter />
    </>
  );
}
