import type { Metadata } from "next";
import Link from "next/link";
import { type RuleSetRow, PricingDesk, type TaxRow } from "../../../components/admin/PricingDesk";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { requireVerifiedStaff } from "../../../lib/staff/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";

export const metadata: Metadata = { title: "Pricing and tax", robots: { index: false } };
export const dynamic = "force-dynamic";

/** Admin: rate lists (activate with maker-checker) and provincial sales tax rules (T-171). */
export default async function PricingAdminPage() {
  const supabase = await supabaseServer();
  await requireVerifiedStaff(supabase, "/admin/pricing");

  const [{ data: sets }, { data: taxes }, { data: cities }] = await Promise.all([
    supabase
      .from("pricing_rule_sets")
      .select(
        "id, version, name, status, note, source_rule_set_id, pricing_rates(id, tier, service, weight_from_g, weight_to_g, base_minor, per_extra_kg_minor, cod_fee_bps, cod_fee_min_minor)",
      )
      .eq("country_code", "PK")
      .order("version", { ascending: false }),
    supabase
      .from("tax_rules")
      .select("province, rate_bps, effective_from, effective_to, source_url")
      .eq("country_code", "PK")
      .order("province"),
    supabase.from("cities").select("province").eq("country_code", "PK"),
  ]);

  const rows: RuleSetRow[] = (
    (sets ?? []) as unknown as {
      id: string;
      version: number;
      name: string;
      status: string;
      note: string | null;
      source_rule_set_id: string | null;
      pricing_rates: {
        id: string;
        tier: string;
        service: string;
        weight_from_g: number;
        weight_to_g: number;
        base_minor: number;
        per_extra_kg_minor: number;
        cod_fee_bps: number;
        cod_fee_min_minor: number;
      }[];
    }[]
  ).map((s) => ({
    id: s.id,
    version: s.version,
    name: s.name,
    status: s.status,
    note: s.note,
    sourceVersion:
      ((sets ?? []) as { id: string; version: number }[]).find((x) => x.id === s.source_rule_set_id)
        ?.version ?? null,
    rates: [...(s.pricing_rates ?? [])]
      .sort(
        (a, b) =>
          a.tier.localeCompare(b.tier) ||
          a.service.localeCompare(b.service) ||
          a.weight_from_g - b.weight_from_g,
      )
      .map((r) => ({
        id: r.id,
        tier: r.tier,
        service: r.service,
        from: r.weight_from_g,
        to: r.weight_to_g,
        base: r.base_minor,
        perKg: r.per_extra_kg_minor,
        codBps: r.cod_fee_bps,
        codMin: r.cod_fee_min_minor,
      })),
  }));
  const taxRows: TaxRow[] = (
    (taxes ?? []) as {
      province: string | null;
      rate_bps: number;
      effective_from: string;
      effective_to: string | null;
      source_url: string;
    }[]
  ).map((x) => ({
    province: x.province,
    percent: x.rate_bps / 100,
    from: x.effective_from,
    to: x.effective_to,
    source: x.source_url,
  }));
  const provinces = [
    ...new Set(
      ((cities ?? []) as { province: string | null }[])
        .map((c) => c.province)
        .filter(Boolean) as string[],
    ),
  ].sort();

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32 }}>
        <h1 className="rx-h2" style={{ marginTop: 0 }}>
          Pricing and tax
        </h1>
        <p>
          <Link href="/admin">Back to admin</Link>
        </p>
        <PricingDesk sets={rows} taxes={taxRows} provinces={provinces} />
      </main>
      <SiteFooter />
    </>
  );
}
