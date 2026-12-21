-- T-174 (founder, 21-22 Dec 2026)
-- 1. The 1,026 earlier deliveries were made from 22 January 2026 (not 2020).
update public.site_counters
set since = date '2026-01-22', updated_at = now(),
    note = 'Deliveries from 22 Jan 2026 until the platform went live (founder, 21 Dec 2026).'
where key = 'deliveries_before_platform';

-- 2. Rate card v4 as a DRAFT: same as live v3, but the COD fee minimum stays Rs 50 (founder).
--    A second admin switches it on at /admin/pricing (maker-checker).
do $$
declare v3 uuid; rs uuid;
begin
  select id into v3 from public.pricing_rule_sets where country_code = 'PK' and version = 3;
  if v3 is null then return; end if;
  insert into public.pricing_rule_sets (country_code, version, name, status, source_rule_set_id, note)
  values ('PK', (select max(version) + 1 from public.pricing_rule_sets where country_code = 'PK'),
          'Rate card v4 (v3 with COD minimum Rs 50)', 'DRAFT', v3,
          'Founder 22 Dec 2026: keep the COD fee minimum at Rs 50; everything else as v3.')
  returning id into rs;
  insert into public.pricing_rates
  select (jsonb_populate_record(null::public.pricing_rates,
           to_jsonb(src) || jsonb_build_object('id', gen_random_uuid(), 'rule_set_id', rs, 'cod_fee_min_minor', 5000))).*
  from public.pricing_rates src where src.rule_set_id = v3;
end $$;

-- 3. Parcel numbers continue after the 1,026 earlier deliveries (founder, 22 Dec 2026):
--    the next booking gets serial 1027 (REPK000001027 + check digit). Numbers already issued
--    are kept, because their labels and delivery codes are already out.
update private.awb_counters set last_serial = greatest(last_serial, 1026) where country_code = 'PK';
