-- T-171: rate card v2 (founder decision 14 Dec 2026: same charges as PostEx), loaded as a DRAFT.
-- Numbers from docs/pricing/launch-rates.md (before tax). It goes live only when an admin who did
-- not create it presses Activate in /admin/pricing (activate_rule_set, maker-checker).
do $$
declare
  rs uuid;
begin
  if exists (select 1 from public.pricing_rule_sets where country_code = 'PK' and version = 2) then
    return;
  end if;
  insert into public.pricing_rule_sets (country_code, version, name, status)
  values ('PK', 2, 'Rate card v2: same as PostEx public calculator (founder decision 14 Dec 2026)', 'DRAFT')
  returning id into rs;
  insert into public.pricing_rates
    (rule_set_id, tier, service, weight_from_g, weight_to_g, base_minor, per_extra_kg_minor, cod_fee_bps, cod_fee_min_minor)
  select rs, t.tier::public.pricing_tier, s.service::public.service_type, w.f, w.t,
         case s.service when 'intra_city' then w.intra else w.inter end,
         case when w.f = 2000 then case s.service when 'intra_city' then 14800 else 26300 end else 0 end,
         100, 5000
  from (values ('walk_in'), ('account')) t(tier)
  cross join (values ('intra_city'), ('inter_city')) s(service)
  cross join (values (0, 500, 13500, 23600), (500, 1000, 14800, 26300),
                     (1000, 2000, 29700, 52700), (2000, 5000, 29700, 52700)) w(f, t, intra, inter);
end $$;
