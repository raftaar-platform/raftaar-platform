import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";
import { NETWORK_MSG, NODE_TYPE_LABEL } from "../../../lib/hub/network-text";
import { requireVerifiedStaff } from "../../../lib/staff/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";
import { saveCity, saveCorridor, saveNode, saveOperator } from "./actions";

export const metadata: Metadata = { title: "Network", robots: { index: false } };
export const dynamic = "force-dynamic";

interface City {
  id: string;
  name: string;
  district: string | null;
  province: string | null;
  is_pilot: boolean;
  active: boolean;
}
interface Node {
  id: string;
  code: string;
  type: string;
  name: string;
  city_id: string;
  parent_node_id: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  phone: string | null;
  active: boolean;
}
interface Operator {
  id: string;
  name: string;
  kind?: string;
  contact_phone: string | null;
  active: boolean;
}
interface Corridor {
  id: string;
  origin_node_id: string;
  destination_node_id: string;
  operator_id: string | null;
  planned_transit_hours: number;
  active: boolean;
}

const s = (v: string | number | null | undefined) =>
  v === null || v === undefined ? "" : String(v);

function CityForm({ c }: { readonly c?: City }) {
  return (
    <form action={saveCity} className="rx-crates__receive">
      {c ? <input type="hidden" name="id" value={c.id} /> : null}
      <input
        className="rx-input"
        name="name"
        placeholder="City"
        defaultValue={s(c?.name)}
        required
      />
      <input
        className="rx-input"
        name="district"
        placeholder="District"
        defaultValue={s(c?.district)}
      />
      <input
        className="rx-input"
        name="province"
        placeholder="Province"
        defaultValue={s(c?.province)}
      />
      <label>
        <input type="checkbox" name="pilot" defaultChecked={c?.is_pilot ?? false} /> Pilot
      </label>
      <label>
        <input type="checkbox" name="active" defaultChecked={c?.active ?? true} /> Open
      </label>
      <button type="submit" className="rx-btn rx-btn--secondary">
        {c ? "Save" : "Add city"}
      </button>
    </form>
  );
}

function NodeForm({
  n,
  cities,
  parents,
}: {
  readonly n?: Node;
  readonly cities: readonly City[];
  readonly parents: readonly Node[];
}) {
  return (
    <form action={saveNode} className="rx-crates__receive">
      {n ? <input type="hidden" name="id" value={n.id} /> : null}
      <input
        className="rx-input rx-ltr"
        dir="ltr"
        name="code"
        placeholder="ISB-OUT-07"
        defaultValue={s(n?.code)}
        required
      />
      <select className="rx-input rx-select" name="type" defaultValue={n?.type ?? "outlet"}>
        {Object.entries(NODE_TYPE_LABEL).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
      <input
        className="rx-input"
        name="name"
        placeholder="Name"
        defaultValue={s(n?.name)}
        required
      />
      <select className="rx-input rx-select" name="city" defaultValue={n?.city_id ?? ""} required>
        <option value="" disabled>
          City
        </option>
        {cities
          .filter((c) => c.active || c.id === n?.city_id)
          .map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
      </select>
      <select className="rx-input rx-select" name="parent" defaultValue={n?.parent_node_id ?? ""}>
        <option value="">No parent (hub or gateway)</option>
        {parents
          .filter((p) => p.id !== n?.id)
          .map((p) => (
            <option key={p.id} value={p.id}>
              {p.code} · {p.name}
            </option>
          ))}
      </select>
      <input
        className="rx-input"
        name="address"
        placeholder="Address"
        defaultValue={s(n?.address)}
      />
      <input
        className="rx-input rx-ltr"
        dir="ltr"
        name="lat"
        placeholder="Latitude"
        defaultValue={s(n?.lat)}
        inputMode="decimal"
      />
      <input
        className="rx-input rx-ltr"
        dir="ltr"
        name="lng"
        placeholder="Longitude"
        defaultValue={s(n?.lng)}
        inputMode="decimal"
      />
      <input
        className="rx-input rx-ltr"
        dir="ltr"
        name="phone"
        placeholder="+923001234567"
        defaultValue={s(n?.phone)}
      />
      <label>
        <input type="checkbox" name="active" defaultChecked={n?.active ?? false} /> Open
      </label>
      <button type="submit" className="rx-btn rx-btn--secondary">
        {n ? "Save" : "Add node"}
      </button>
    </form>
  );
}

function OperatorForm({ o }: { readonly o?: Operator }) {
  return (
    <form action={saveOperator} className="rx-crates__receive">
      {o ? <input type="hidden" name="id" value={o.id} /> : null}
      <input
        className="rx-input"
        name="name"
        placeholder="Bus or truck company"
        defaultValue={s(o?.name)}
        required
      />
      <select className="rx-input rx-select" name="kind" defaultValue={o?.kind ?? "bus_company"}>
        <option value="bus_company">Bus company</option>
        <option value="truck_owner">Truck owner</option>
        <option value="van_owner">Van owner</option>
        <option value="other">Other</option>
      </select>
      <input
        className="rx-input rx-ltr"
        dir="ltr"
        name="phone"
        placeholder="+923001234567"
        defaultValue={s(o?.contact_phone)}
      />
      <label>
        <input type="checkbox" name="active" defaultChecked={o?.active ?? true} /> Active
      </label>
      <button type="submit" className="rx-btn rx-btn--secondary">
        {o ? "Save" : "Add operator"}
      </button>
    </form>
  );
}

function CorridorForm({
  c,
  ends,
  operators,
}: {
  readonly c?: Corridor;
  readonly ends: readonly Node[];
  readonly operators: readonly Operator[];
}) {
  return (
    <form action={saveCorridor} className="rx-crates__receive">
      {c ? <input type="hidden" name="id" value={c.id} /> : null}
      {(["origin", "destination"] as const).map((k) => (
        <select
          key={k}
          className="rx-input rx-select"
          name={k}
          required
          defaultValue={(k === "origin" ? c?.origin_node_id : c?.destination_node_id) ?? ""}
        >
          <option value="" disabled>
            {k === "origin" ? "From" : "To"}
          </option>
          {ends.map((n) => (
            <option key={n.id} value={n.id}>
              {n.code}
            </option>
          ))}
        </select>
      ))}
      <select className="rx-input rx-select" name="operator" defaultValue={c?.operator_id ?? ""}>
        <option value="">Any operator</option>
        {operators.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
      <input
        className="rx-input rx-ltr"
        dir="ltr"
        name="hours"
        placeholder="Planned hours"
        defaultValue={s(c?.planned_transit_hours)}
        inputMode="decimal"
        required
      />
      <label>
        <input type="checkbox" name="active" defaultChecked={c?.active ?? true} /> Active
      </label>
      <button type="submit" className="rx-btn rx-btn--secondary">
        {c ? "Save" : "Add corridor"}
      </button>
    </form>
  );
}

/** Network admin (T-144, TRD 3.11): open a city, hub, gateway or outlet, operators and corridors, without code. */
export default async function NetworkPage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const supabase = await supabaseServer();
  await requireVerifiedStaff(supabase, "/admin/network");
  const [cities, nodes, operators, corridors] = await Promise.all([
    supabase.from("cities").select("id, name, district, province, is_pilot, active").order("name"),
    supabase
      .from("nodes")
      .select("id, code, type, name, city_id, parent_node_id, address, lat, lng, phone, active")
      .order("code"),
    supabase
      .from("transport_operators")
      .select("id, name, contact_phone, active, kind")
      .order("name"),
    supabase
      .from("corridors")
      .select(
        "id, origin_node_id, destination_node_id, operator_id, planned_transit_hours, active",
      ),
  ]);
  const cs = (cities.data ?? []) as City[];
  const ns = (nodes.data ?? []) as Node[];
  const os = (operators.data ?? []) as Operator[];
  const crs = (corridors.data ?? []) as Corridor[];
  const parents = ns.filter((n) => n.type === "city_hub" || n.type === "gateway");
  const code = (nid: string) => ns.find((n) => n.id === nid)?.code ?? "?";
  const sp = await searchParams;
  const r = typeof sp.r === "string" ? sp.r : "";

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32 }}>
        <h1 className="rx-h2">Network</h1>
        <p>
          <Link href="/admin">Back to admin</Link> · Open a new outlet: add it under its city&apos;s
          hub, tick Open, then give staff their role in <Link href="/admin/staff">Staff</Link>.
          Delivery zones are set by each hub at <Link href="/hub/zones">Hub zones</Link>.
        </p>
        {NETWORK_MSG[r] ? (
          <Banner tone={r === "ok" ? "success" : "danger"}>{NETWORK_MSG[r]}</Banner>
        ) : null}

        <section id="nodes" className="rx-card" style={{ marginTop: 16 }}>
          <h2 className="rx-h3" style={{ marginTop: 0 }}>
            Hubs, gateways and outlets ({ns.length})
          </h2>
          <NodeForm cities={cs} parents={parents} />
          {cs.map((c) => {
            const here = ns.filter((n) => n.city_id === c.id);
            if (here.length === 0) return null;
            return (
              <div key={c.id} style={{ marginTop: 12 }}>
                <h3 className="rx-h4">{c.name}</h3>
                <ul className="rx-crates__list">
                  {here.map((n) => (
                    <li key={n.id}>
                      <details>
                        <summary>
                          <span className="rx-ltr">{n.code}</span> · {n.name} ·{" "}
                          {NODE_TYPE_LABEL[n.type] ?? n.type}
                          {n.parent_node_id ? ` · under ${code(n.parent_node_id)}` : ""} ·{" "}
                          <span className={`rx-chip ${n.active ? "rx-chip--success" : ""}`}>
                            {n.active ? "Open" : "Closed"}
                          </span>
                        </summary>
                        <NodeForm n={n} cities={cs} parents={parents} />
                      </details>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </section>

        <section id="cities" className="rx-card" style={{ marginTop: 16 }}>
          <h2 className="rx-h3" style={{ marginTop: 0 }}>
            Cities ({cs.length})
          </h2>
          <CityForm />
          <ul className="rx-crates__list">
            {cs.map((c) => (
              <li key={c.id}>
                <details>
                  <summary>
                    {c.name} {c.province ? `· ${c.province}` : ""} {c.is_pilot ? "· pilot" : ""} ·{" "}
                    {c.active ? "open" : "closed"}
                  </summary>
                  <CityForm c={c} />
                </details>
              </li>
            ))}
          </ul>
        </section>

        <section id="operators" className="rx-card" style={{ marginTop: 16 }}>
          <h2 className="rx-h3" style={{ marginTop: 0 }}>
            Transport operators ({os.length})
          </h2>
          <OperatorForm />
          <ul className="rx-crates__list">
            {os.map((o) => (
              <li key={o.id}>
                <details>
                  <summary>
                    {o.name} {o.active ? "" : "· inactive"}
                  </summary>
                  <OperatorForm o={o} />
                </details>
              </li>
            ))}
          </ul>
        </section>

        <section id="corridors" className="rx-card" style={{ marginTop: 16 }}>
          <h2 className="rx-h3" style={{ marginTop: 0 }}>
            Corridors ({crs.length})
          </h2>
          <CorridorForm ends={parents} operators={os} />
          <ul className="rx-crates__list">
            {crs.map((c) => (
              <li key={c.id}>
                <details>
                  <summary>
                    <span className="rx-ltr">
                      {code(c.origin_node_id)} → {code(c.destination_node_id)}
                    </span>{" "}
                    · {os.find((o) => o.id === c.operator_id)?.name ?? "any operator"} ·{" "}
                    {c.planned_transit_hours} h{c.active ? "" : " · inactive"}
                  </summary>
                  <CorridorForm c={c} ends={parents} operators={os} />
                </details>
              </li>
            ))}
          </ul>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
