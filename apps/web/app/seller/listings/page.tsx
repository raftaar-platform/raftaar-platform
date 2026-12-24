import { listingActions, percentOff, type ListingStatus } from "@raftaar/domain";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";
import { EmptyRow } from "../../../components/ui/EmptyRow";
import { Field, Input, Select } from "../../../components/ui/Field";
import { LISTING_TEXT } from "../../../lib/market/listing-text";
import { rs } from "../../../lib/shared/format";
import { supabaseServer } from "../../../lib/supabase/server";
import { listingAction, saveListing } from "./actions";

export const metadata: Metadata = { title: "Marketplace listings", robots: { index: false } };
export const dynamic = "force-dynamic";

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

interface ListingRow {
  id: string;
  fulfilment_sku_id: string;
  node_id: string;
  category_id: string;
  title_en: string;
  title_ur: string | null;
  description_en: string | null;
  description_ur: string | null;
  price_minor: number;
  compare_at_minor: number | null;
  return_days: number;
  status: ListingStatus;
  reject_reason: string | null;
}

const CHIP: Record<ListingStatus, string> = {
  draft: "rx-chip",
  review: "rx-chip rx-chip--warning",
  live: "rx-chip rx-chip--success",
  paused: "rx-chip",
  rejected: "rx-chip rx-chip--danger",
  removed: "rx-chip",
};

/** Seller: marketplace listings from stock kept at our hubs; every change is checked (T-560). */
export default async function SellerListings({
  searchParams,
}: {
  readonly searchParams: Promise<SP>;
}) {
  const sp = await searchParams;
  const lang = one(sp.lang) === "en" ? "en" : "ur";
  const t = LISTING_TEXT[lang];
  const other = lang === "ur" ? "en" : "ur";
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: roles } = await supabase
    .from("role_assignments")
    .select("role, seller_id")
    .eq("profile_id", user.id)
    .is("revoked_at", null);
  const seller = (roles ?? []).find((r) => r.role === "seller_owner" || r.role === "seller_staff")
    ?.seller_id as string | undefined;
  if (!seller) redirect("/seller/onboarding");

  const [{ data: skus }, { data: bins }, { data: cats }, { data: rows }] = await Promise.all([
    supabase
      .from("fulfilment_skus")
      .select("id, code, name")
      .eq("seller_id", seller)
      .eq("active", true)
      .order("code"),
    supabase.from("fulfilment_bins").select("node_id, nodes(code)").eq("seller_id", seller),
    supabase.from("market_categories").select("id, name_en, name_ur").order("sort"),
    supabase
      .from("market_listings")
      .select(
        "id, fulfilment_sku_id, node_id, category_id, title_en, title_ur, description_en, description_ur, price_minor, compare_at_minor, return_days, status, reject_reason",
      )
      .eq("seller_id", seller)
      .neq("status", "removed")
      .order("updated_at", { ascending: false })
      .limit(200),
  ]);
  const skuRows = (skus ?? []) as { id: string; code: string; name: string }[];
  const hubs = new Map<string, string>();
  for (const b of (bins ?? []) as unknown as { node_id: string; nodes: { code: string } | null }[])
    hubs.set(b.node_id, b.nodes?.code ?? "Hub");
  const catRows = (cats ?? []) as { id: string; name_en: string; name_ur: string }[];
  const list = (rows ?? []) as ListingRow[];
  const skuName = new Map(skuRows.map((s) => [s.id, `${s.code} · ${s.name}`]));
  const editing = list.find((l) => l.id === one(sp.edit));
  const msg = one(sp.msg);
  const good = msg === "draft" || msg === "review" || msg === "ok";
  const hidden = <input type="hidden" name="lang" value={lang} />;
  const canList = skuRows.length > 0 && hubs.size > 0 && catRows.length > 0;

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32, maxWidth: 900 }}>
        <div lang={lang} dir={lang === "ur" ? "rtl" : "ltr"}>
          <p>
            <Link href={`/seller/fulfilment`}>{t.back}</Link>
          </p>
          <div className="rx-book__head">
            <h1 className="rx-h2" style={{ margin: 0 }}>
              {t.title}
            </h1>
            <Link className="rx-langswitch" lang={other} href={`/seller/listings?lang=${other}`}>
              {t.switchTo}
            </Link>
          </div>
          <p className="rx-lead">{t.lead}</p>
          {msg && t.msg[msg] ? (
            <Banner tone={good ? "success" : "danger"}>{t.msg[msg]}</Banner>
          ) : null}

          <section className="rx-card" aria-labelledby="form-h">
            <h2 id="form-h" className="rx-h3" style={{ marginTop: 0 }}>
              {editing ? t.editTitle : t.newTitle}
            </h2>
            {canList ? (
              <form action={saveListing} className="rx-kyc__form">
                {hidden}
                <input type="hidden" name="seller" value={seller} />
                {editing ? <input type="hidden" name="edit" value={editing.id} /> : null}
                <Field id="sku" label={t.sku}>
                  <Select
                    id="sku"
                    defaultValue={editing?.fulfilment_sku_id ?? ""}
                    options={skuRows.map((s) => ({ value: s.id, label: `${s.code} · ${s.name}` }))}
                  />
                </Field>
                <Field id="node" label={t.hub}>
                  <Select
                    id="node"
                    defaultValue={editing?.node_id ?? ""}
                    options={[...hubs].map(([id, code]) => ({ value: id, label: code }))}
                  />
                </Field>
                <Field id="category" label={t.category}>
                  <Select
                    id="category"
                    defaultValue={editing?.category_id ?? ""}
                    options={catRows.map((c) => ({
                      value: c.id,
                      label: lang === "ur" ? c.name_ur : c.name_en,
                    }))}
                  />
                </Field>
                <Field id="title_en" label={t.titleEn}>
                  <Input
                    id="title_en"
                    defaultValue={editing?.title_en ?? ""}
                    minLength={3}
                    maxLength={120}
                    required
                  />
                </Field>
                <Field id="title_ur" label={t.titleUr}>
                  <Input id="title_ur" defaultValue={editing?.title_ur ?? ""} maxLength={120} />
                </Field>
                <div className="rx-field">
                  <label htmlFor="description_en" className="rx-field__label">
                    {t.descEn}
                  </label>
                  <textarea
                    id="description_en"
                    name="description_en"
                    className="rx-input"
                    rows={3}
                    maxLength={2000}
                    defaultValue={editing?.description_en ?? ""}
                  />
                </div>
                <div className="rx-field">
                  <label htmlFor="description_ur" className="rx-field__label">
                    {t.descUr}
                  </label>
                  <textarea
                    id="description_ur"
                    name="description_ur"
                    className="rx-input"
                    rows={3}
                    maxLength={2000}
                    lang="ur"
                    dir="rtl"
                    defaultValue={editing?.description_ur ?? ""}
                  />
                </div>
                <Field id="price" label={t.price}>
                  <Input
                    id="price"
                    inputMode="decimal"
                    defaultValue={editing ? String(editing.price_minor / 100) : ""}
                    required
                  />
                </Field>
                <Field id="compare_at" label={t.compareAt} hint={t.compareAtHint}>
                  <Input
                    id="compare_at"
                    inputMode="decimal"
                    defaultValue={
                      editing?.compare_at_minor ? String(editing.compare_at_minor / 100) : ""
                    }
                  />
                </Field>
                <Field id="return_days" label={t.returnDays}>
                  <Input
                    id="return_days"
                    inputMode="numeric"
                    defaultValue={String(editing?.return_days ?? 7)}
                    required
                  />
                </Field>
                <div className="rx-actions" style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                  <button type="submit" name="submit" value="1" className="rx-btn rx-btn--primary">
                    {t.submit}
                  </button>
                  <button
                    type="submit"
                    name="submit"
                    value="0"
                    className="rx-btn rx-btn--secondary"
                  >
                    {t.saveDraft}
                  </button>
                  {editing ? (
                    <Link href={`/seller/listings?lang=${lang}`} className="rx-btn rx-btn--ghost">
                      {t.cancelEdit}
                    </Link>
                  ) : null}
                </div>
              </form>
            ) : (
              <p>{t.noSku}</p>
            )}
          </section>

          <h2 className="rx-h3">{t.listTitle}</h2>
          <div className="rx-table-wrap">
            <table className="rx-table">
              <thead>
                <tr>
                  <th>{t.titleEn}</th>
                  <th>{t.sku}</th>
                  <th>{t.price}</th>
                  <th>{t.hub}</th>
                  <th>{t.statusCol}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {list.length === 0 ? <EmptyRow cols={6} text={t.empty} /> : null}
                {list.map((l) => {
                  const off = percentOff(l.price_minor, l.compare_at_minor);
                  return (
                    <tr key={l.id}>
                      <td data-label={t.titleEn}>
                        {lang === "ur" && l.title_ur ? l.title_ur : l.title_en}
                        {l.status === "rejected" && l.reject_reason ? (
                          <small className="rx-field__hint" style={{ display: "block" }}>
                            {t.rejected}: {l.reject_reason}
                          </small>
                        ) : null}
                      </td>
                      <td data-label={t.sku} className="rx-ltr">
                        {skuName.get(l.fulfilment_sku_id) ?? "—"}
                      </td>
                      <td data-label={t.price}>
                        {rs(l.price_minor)}
                        {off ? ` (−${off}%)` : ""}
                      </td>
                      <td data-label={t.hub} className="rx-ltr">
                        {hubs.get(l.node_id) ?? "—"}
                      </td>
                      <td data-label={t.statusCol}>
                        <span className={CHIP[l.status]}>{t.status[l.status]}</span>
                      </td>
                      <td data-label="">
                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                          <Link
                            href={`/seller/listings?lang=${lang}&edit=${l.id}`}
                            className="rx-btn rx-btn--secondary rx-btn--sm"
                          >
                            {t.edit}
                          </Link>
                          {listingActions(l.status).map((a) => (
                            <form key={a} action={listingAction}>
                              {hidden}
                              <input type="hidden" name="listing" value={l.id} />
                              <input type="hidden" name="action" value={a} />
                              <button
                                type="submit"
                                className={`rx-btn rx-btn--sm ${a === "remove" ? "rx-btn--ghost" : "rx-btn--secondary"}`}
                              >
                                {t.actions[a]}
                              </button>
                            </form>
                          ))}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
