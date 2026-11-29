-- T-027: pilot network and launch rate card.
--
-- Network: hub-and-spoke from Islamabad for the north cluster, Multan for the south,
-- both directions. Transit hours are planning estimates; hubs stay inactive until
-- each one opens. Bus legs use the placeholder operator until real operators are signed.
--
-- Rates: founder decision (29 Nov 2026) to price in line with TCS and Leopards retail
-- rates; see docs/pricing/launch-rates.md for sources. Amounts are before tax (tax comes
-- from tax_rules). The set is a DRAFT: two admins must review and activate it.

insert into public.corridors (origin_node_id, destination_node_id, operator_id, planned_transit_hours)
select o.id, d.id,
       case when r.bus then (select id from public.transport_operators where name = 'Pilot bus operator (to be named)') end,
       r.hours
from (values
  ('ISB-HUB-01', 'RWP-HUB-01', 1.0, false),
  ('ISB-HUB-01', 'WAH-HUB-01', 1.5, false),
  ('ISB-HUB-01', 'TXL-HUB-01', 1.5, false),
  ('ISB-HUB-01', 'PEW-HUB-01', 3.0, true),
  ('ISB-HUB-01', 'MUX-HUB-01', 9.0, true),
  ('MUX-HUB-01', 'RYK-HUB-01', 4.5, true)
) as r(a, b, hours, bus)
cross join lateral (values (r.a, r.b), (r.b, r.a)) as dir(from_code, to_code)
join public.nodes o on o.code = dir.from_code
join public.nodes d on d.code = dir.to_code
where not exists (
  select 1 from public.corridors c where c.origin_node_id = o.id and c.destination_node_id = d.id
);

insert into public.pricing_rule_sets (country_code, version, name)
values ('PK', 1, 'Launch rates, in line with TCS and Leopards (review before activating)');

insert into public.pricing_rates (rule_set_id, service, weight_from_g, weight_to_g, base_minor,
                                  per_extra_kg_minor, cod_fee_bps, cod_fee_min_minor, insurance_bps)
select rs.id, r.service::public.service_type, r.w_from, r.w_to, r.base_rs * 100, r.extra_rs * 100, 100, 5000, 0
from public.pricing_rule_sets rs
cross join (values
  -- service,     from g, to g,  base Rs, extra Rs per kg above the last slab
  ('intra_city',      0,   500,    300,   0),
  ('intra_city',    500,  1000,    450,   0),
  ('intra_city',   1000,  2000,    750,   0),
  ('intra_city',   2000,  5000,   1600, 320),
  ('inter_city',      0,   500,    400,   0),
  ('inter_city',    500,  1000,    650,   0),
  ('inter_city',   1000,  2000,   1150,   0),
  ('inter_city',   2000,  5000,   2600, 520)
) as r(service, w_from, w_to, base_rs, extra_rs)
where rs.country_code = 'PK' and rs.version = 1;
