import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { ParcelList, type PickupRow } from "../../../components/seller/ParcelList";
import { SellerNav } from "../../../components/seller/SellerNav";
import { BOOKING_TEXT } from "../../../lib/booking/booking-text";
import {
  asFilter,
  asPage,
  cleanSearch,
  FILTER_STATES,
  FILTERS,
  isSlot,
  PAGE_SIZE,
  parseParcelRows,
  pickupDates,
} from "../../../lib/booking/parcels-list";
import { PARCELS_TEXT } from "../../../lib/booking/parcels-text";
import { supabaseServer } from "../../../lib/supabase/server";

export const metadata: Metadata = { title: "Parcels", robots: { index: false } };

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Seller parcel list (T-105): search, filter tabs, pages of 50, pickup requests. RLS limits rows to the seller. */
export default async function ParcelsPage({
  searchParams,
}: {
  readonly searchParams: Promise<SP>;
}) {
  const sp = await searchParams;
  const lang = one(sp.lang) === "en" ? "en" : "ur";
  const t = PARCELS_TEXT[lang];
  const filter = asFilter(one(sp.f));
  const q = cleanSearch(one(sp.q));
  const page = asPage(one(sp.page));

  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // Filter by the user's own sellers explicitly so the database uses the seller index
  // instead of checking every parcel against the access policy (T-151 load test).
  const { data: mine } = await supabase.from("sellers").select("id");
  const sellerIds = (mine ?? []).map((r) => String(r.id));
  let query = supabase
    .from("parcels")
    .select(
      "id, awb, state, receiver_name, cod_amount_minor, created_at, cities:receiver_city_id(name)",
    )
    .in("seller_id", sellerIds.length ? sellerIds : ["00000000-0000-0000-0000-000000000000"])
    .order("created_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE); // one extra row tells us there is a next page
  const states = FILTER_STATES[filter];
  if (states) query = query.in("state", states);
  if (q) query = query.or(`awb.ilike.%${q.replace(/ /g, "")}%,receiver_name.ilike.%${q}%`);

  const [parcels, pickups, claimed] = await Promise.all([
    query,
    supabase
      .from("seller_pickups")
      .select("id, ref, pickup_date, slot, status, parcel_count")
      .in("status", ["REQUESTED", "SCHEDULED"])
      .order("pickup_date"),
    supabase
      .from("seller_pickup_parcels")
      .select("parcel_id, seller_pickups!inner(status)")
      .neq("seller_pickups.status", "CANCELLED"),
  ]);
  const inPickup = new Set((claimed.data ?? []).map((r) => String(r.parcel_id)));
  const all = parseParcelRows(parcels.data, inPickup);
  const rows = all.slice(0, PAGE_SIZE);
  const hasNext = all.length > PAGE_SIZE;
  const pickupRows: PickupRow[] = (pickups.data ?? []).flatMap((p) =>
    isSlot(p.slot)
      ? [
          {
            id: p.id,
            ref: p.ref,
            date: p.pickup_date,
            slot: p.slot,
            status: p.status,
            count: p.parcel_count,
          },
        ]
      : [],
  );

  const href = (over: Record<string, string | number>) => {
    const u = new URLSearchParams({ lang, f: filter, ...(q ? { q } : {}), page: String(page) });
    for (const [k, v] of Object.entries(over)) u.set(k, String(v));
    return `/seller/parcels?${u.toString()}`;
  };
  const other = lang === "ur" ? "en" : "ur";

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32 }}>
        <div className="rx-dash" lang={lang} dir={lang === "ur" ? "rtl" : "ltr"}>
          <SellerNav lang={lang} active="parcels" />
          <div className="rx-dash__main">
            <div className="rx-book__head">
              <h1 className="rx-h2" style={{ margin: 0 }}>
                {t.title}
              </h1>
              <Link className="rx-langswitch" lang={other} href={href({ lang: other })}>
                {BOOKING_TEXT[lang].switchTo}
              </Link>
            </div>
            <p className="rx-lead">{t.lead}</p>

            <form className="rx-plist__search" action="/seller/parcels" role="search">
              <input type="hidden" name="lang" value={lang} />
              <input type="hidden" name="f" value={filter} />
              <input
                className="rx-input"
                name="q"
                defaultValue={q}
                placeholder={t.search}
                aria-label={t.search}
                maxLength={40}
              />
              <button type="submit" className="rx-btn rx-btn--secondary">
                {t.searchBtn}
              </button>
            </form>
            <nav className="rx-tabs rx-plist__tabs" aria-label={t.title}>
              {FILTERS.map((f) => (
                <Link
                  key={f}
                  href={href({ f, page: 1 })}
                  className={`rx-tab${f === filter ? " is-active" : ""}`}
                  aria-current={f === filter ? "page" : undefined}
                >
                  {t.filters[f]}
                </Link>
              ))}
            </nav>

            <ParcelList lang={lang} rows={rows} pickups={pickupRows} dates={pickupDates()} />

            {page > 1 || hasNext ? (
              <nav className="rx-plist__pages" aria-label="Pages">
                {page > 1 ? (
                  <Link
                    href={href({ page: page - 1 })}
                    className="rx-btn rx-btn--secondary rx-btn--sm"
                  >
                    {t.prev}
                  </Link>
                ) : (
                  <span />
                )}
                {hasNext ? (
                  <Link
                    href={href({ page: page + 1 })}
                    className="rx-btn rx-btn--secondary rx-btn--sm"
                  >
                    {t.next}
                  </Link>
                ) : null}
              </nav>
            ) : null}
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
