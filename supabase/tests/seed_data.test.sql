-- T-027 seed data tests. Always rolls back; success = ERROR: ALL_TESTS_PASSED.

do $$
declare
  n int; rs uuid; q jsonb; isb_city uuid; rwp_city uuid; prev int; r record; svc text;
begin
  -- network: every hub reachable from Islamabad, both directions
  select count(*) into n from public.corridors;
  assert n >= 12, 'twelve directed corridors seeded: ' || n;
  select count(*) into n
  from public.nodes h
  where h.type = 'city_hub' and h.code <> 'ISB-HUB-01'
    and not exists (
      with recursive reach(id) as (
        select id from public.nodes where code = 'ISB-HUB-01'
        union
        select c.destination_node_id from public.corridors c join reach on c.origin_node_id = reach.id
        where c.active
      ) select 1 from reach where reach.id = h.id);
  assert n = 0, 'every city hub reachable from Islamabad';
  select count(*) into n from public.corridors c
  where not exists (select 1 from public.corridors b
                    where b.origin_node_id = c.destination_node_id and b.destination_node_id = c.origin_node_id);
  assert n = 0, 'every corridor has a return leg';

  -- launch rate card: a draft waiting for two admins
  select id into rs from public.pricing_rule_sets where country_code = 'PK' and version = 1;
  assert rs is not null, 'launch rate card exists';
  assert (select status from public.pricing_rule_sets where id = rs) = 'DRAFT', 'launch card is a draft until two admins activate it';
  assert not exists (select 1 from public.pricing_rule_sets where country_code = 'PK' and version = 1 and approved_by is not null),
    'nobody pre-approved it';

  -- slabs are contiguous from 0 g for each service, and only the top slab has a per-kg rate
  foreach svc in array array['intra_city', 'inter_city'] loop
    prev := 0;
    for r in select * from public.pricing_rates where rule_set_id = rs and service = svc::public.service_type
             and tier = 'walk_in' order by weight_from_g loop
      assert r.weight_from_g = prev, svc || ' slab gap at ' || prev;
      prev := r.weight_to_g;
    end loop;
    assert prev = 5000, svc || ' slabs reach 5 kg';
    select count(*) into n from public.pricing_rates
    where rule_set_id = rs and service = svc::public.service_type and per_extra_kg_minor > 0 and tier = 'walk_in';
    assert n = 1, svc || ' has one per-kg rate (top slab)';
    -- account tier (T-095) mirrors the walk-in slabs and is cheaper on every one of them
    select count(*) into n from public.pricing_rates a
    join public.pricing_rates w on w.rule_set_id = a.rule_set_id and w.service = a.service
      and w.weight_from_g = a.weight_from_g and w.weight_to_g = a.weight_to_g and w.tier = 'walk_in'
    where a.rule_set_id = rs and a.service = svc::public.service_type and a.tier = 'account'
      and a.base_minor < w.base_minor and a.per_extra_kg_minor <= w.per_extra_kg_minor;
    assert n = 4, svc || ' has 4 account slabs, each below walk-in';
  end loop;
  select count(*) into n from public.pricing_rates where rule_set_id = rs and (cod_fee_bps <> 100 or cod_fee_min_minor <> 5000);
  assert n = 0, 'COD 1%, minimum Rs 50 on every slab';

  -- spot prices (before tax), in line with TCS and Leopards
  select id into isb_city from public.cities where name = 'Islamabad';
  select id into rwp_city from public.cities where name = 'Rawalpindi';
  q := private.quote('PK', 'intra_city', isb_city, isb_city, 500, 0, 0, rs);
  assert (q->>'delivery_fee_minor')::bigint = 30000, '0.5 kg in city Rs 300';
  q := private.quote('PK', 'intra_city', isb_city, isb_city, 1000, 0, 0, rs);
  assert (q->>'delivery_fee_minor')::bigint = 45000, '1 kg in city Rs 450';
  q := private.quote('PK', 'inter_city', isb_city, rwp_city, 1000, 0, 0, rs);
  assert (q->>'delivery_fee_minor')::bigint = 65000, '1 kg between cities Rs 650';
  q := private.quote('PK', 'intra_city', isb_city, isb_city, 7000, 0, 0, rs);
  assert (q->>'delivery_fee_minor')::bigint = 224000, '7 kg in city: Rs 1,600 + 2 x Rs 320';
  q := private.quote('PK', 'inter_city', isb_city, rwp_city, 800, 300000, 0, rs);
  assert (q->>'cod_fee_minor')::bigint = 5000, 'COD on Rs 3,000 hits the Rs 50 minimum';
  q := private.quote('PK', 'inter_city', isb_city, rwp_city, 800, 1000000, 0, rs);
  assert (q->>'cod_fee_minor')::bigint = 10000, 'COD on Rs 10,000 is Rs 100';

  -- bookings stay closed until the card is activated
  begin
    perform private.quote('PK', 'intra_city', isb_city, isb_city, 500, 0, 0);
    assert exists (select 1 from public.pricing_rule_sets where country_code = 'PK' and status = 'ACTIVE'),
      'quoting without an active card must fail';
  exception when no_data_found then null;
  end;

  raise exception 'ALL_TESTS_PASSED';
end $$;
