-- T-095: two price tiers. Founder decision, 30 Nov 2026 (approved in chat):
--  * walk_in  - customers without an account: the existing PK v1 rates (Leopards walk-in level).
--  * account  - approved sellers with a COD account: about 35% lower, close to TCS/Leopards
--               corporate rates. COD fee stays 1%, minimum Rs 50.
-- The tier is decided by the database from the caller's seller account, never by the client.

create type public.pricing_tier as enum ('walk_in', 'account');

alter table public.pricing_rates
  add column tier public.pricing_tier not null default 'walk_in';

comment on column public.pricing_rates.tier is
  'walk_in: no account. account: approved seller with a COD account (T-095).';

-- Account rates for PK v1 (draft). COD fee, its minimum and insurance are copied from the
-- walk-in row of the same slab so the only difference is the delivery fee.
insert into public.pricing_rates
  (rule_set_id, service, origin_city_id, destination_city_id, weight_from_g, weight_to_g,
   base_minor, per_extra_kg_minor, cod_fee_bps, cod_fee_min_minor, insurance_bps, tier)
select w.rule_set_id, w.service, w.origin_city_id, w.destination_city_id, w.weight_from_g,
       w.weight_to_g, a.base_rs * 100, a.extra_rs * 100, w.cod_fee_bps, w.cod_fee_min_minor,
       w.insurance_bps, 'account'
from public.pricing_rates w
join public.pricing_rule_sets rs on rs.id = w.rule_set_id and rs.country_code = 'PK' and rs.version = 1
join (values
  ('intra_city', 0,    200,  0),
  ('intra_city', 500,  280,  0),
  ('intra_city', 1000, 450,  0),
  ('intra_city', 2000, 1050, 210),
  ('inter_city', 0,    260,  0),
  ('inter_city', 500,  380,  0),
  ('inter_city', 1000, 650,  0),
  ('inter_city', 2000, 1700, 340)
) as a(service, weight_from_g, base_rs, extra_rs)
  on a.service = w.service::text and a.weight_from_g = w.weight_from_g
where w.tier = 'walk_in' and w.origin_city_id is null and w.destination_city_id is null;

-- The quote now picks rates of one tier. Signature grows by one defaulted argument.
drop function private.quote(char, public.service_type, uuid, uuid, int, bigint, bigint, uuid);

create function private.quote(
  p_country char, p_service public.service_type, p_origin_city uuid, p_destination_city uuid,
  p_weight_g int, p_cod_minor bigint, p_declared_minor bigint, p_rule_set uuid default null,
  p_tier public.pricing_tier default 'walk_in')
returns jsonb
language plpgsql stable security definer
set search_path to ''
as $function$
declare
  rs public.pricing_rule_sets%rowtype;
  r public.pricing_rates%rowtype;
  extra_kg int;
  fee bigint; cod_fee bigint; insurance bigint; taxable bigint; tax bigint := 0;
  tax_bps int := 0; v_province text; cur char(3);
begin
  if p_rule_set is not null then
    select * into rs from public.pricing_rule_sets where id = p_rule_set;
  else
    select * into rs from public.pricing_rule_sets
    where country_code = p_country and status = 'ACTIVE' and effective_from <= now();
  end if;
  if rs.id is null then
    raise exception 'NO_ACTIVE_PRICING for %', p_country using errcode = 'no_data_found';
  end if;
  select * into r from public.pricing_rates x
  where x.rule_set_id = rs.id and x.service = p_service and x.tier = p_tier
    and (x.origin_city_id is null or x.origin_city_id = p_origin_city)
    and (x.destination_city_id is null or x.destination_city_id = p_destination_city)
    and p_weight_g > x.weight_from_g and p_weight_g <= x.weight_to_g
  order by (x.origin_city_id is not null)::int + (x.destination_city_id is not null)::int desc
  limit 1;
  if r.id is null then
    select * into r from public.pricing_rates x
    where x.rule_set_id = rs.id and x.service = p_service and x.tier = p_tier
      and (x.origin_city_id is null or x.origin_city_id = p_origin_city)
      and (x.destination_city_id is null or x.destination_city_id = p_destination_city)
      and p_weight_g > x.weight_to_g
    order by x.weight_to_g desc,
             (x.origin_city_id is not null)::int + (x.destination_city_id is not null)::int desc
    limit 1;
    if r.id is null then
      raise exception 'NO_RATE for % (%) at % g', p_service, p_tier, p_weight_g
        using errcode = 'no_data_found';
    end if;
    extra_kg := ceil((p_weight_g - r.weight_to_g) / 1000.0)::int;
  else
    extra_kg := 0;
  end if;
  fee := r.base_minor + extra_kg * r.per_extra_kg_minor;
  cod_fee := case when p_cod_minor > 0
                  then greatest(private.percent_of_minor(p_cod_minor, r.cod_fee_bps), r.cod_fee_min_minor)
                  else 0 end;
  insurance := private.percent_of_minor(coalesce(p_declared_minor, 0), r.insurance_bps);
  taxable := fee + cod_fee + insurance;
  select c.province into v_province from public.cities c where c.id = p_origin_city;
  select coalesce(sum(t.rate_bps), 0) into tax_bps from public.tax_rules t
  where t.country_code = p_country
    and (t.province is null or t.province = v_province)
    and t.effective_from <= current_date and (t.effective_to is null or t.effective_to > current_date);
  tax := private.percent_of_minor(taxable, tax_bps);
  select currency into cur from public.countries where code = p_country;
  return jsonb_build_object(
    'rule_set_id', rs.id, 'rule_set_version', rs.version, 'currency', cur, 'tier', p_tier,
    'delivery_fee_minor', fee, 'cod_fee_minor', cod_fee, 'insurance_minor', insurance,
    'tax_bps', tax_bps, 'tax_minor', tax, 'total_minor', taxable + tax);
end $function$;

revoke all on function private.quote(char, public.service_type, uuid, uuid, int, bigint, bigint, uuid, public.pricing_tier)
  from public, anon, authenticated;

-- Which tier applies to the signed-in caller: account if they own or staff an active seller.
create function private.caller_pricing_tier()
returns public.pricing_tier
language sql stable security definer
set search_path to ''
as $function$
  select case when exists (
    select 1 from public.role_assignments ra
    join public.sellers s on s.id = ra.seller_id
    where ra.profile_id = (select auth.uid())
      and ra.role in ('seller_owner', 'seller_staff')
      and ra.revoked_at is null
      and s.status = 'active'
  ) then 'account'::public.pricing_tier else 'walk_in'::public.pricing_tier end
$function$;

revoke all on function private.caller_pricing_tier() from public, anon, authenticated;

create or replace function public.quote_price(
  p_service public.service_type, p_origin_city uuid, p_destination_city uuid, p_weight_g int,
  p_cod_minor bigint default 0, p_declared_minor bigint default 0)
returns jsonb
language plpgsql stable security definer
set search_path to ''
as $function$
declare
  cc char(2);
begin
  if (select auth.uid()) is null then
    raise exception 'NOT_SIGNED_IN' using errcode = 'insufficient_privilege';
  end if;
  if p_weight_g is null or p_weight_g < 1 or p_weight_g > 100000 then
    raise exception 'WEIGHT_OUT_OF_RANGE' using errcode = 'check_violation';
  end if;
  select country_code into cc from public.cities where id = p_origin_city;
  return private.quote(cc, p_service, p_origin_city, p_destination_city, p_weight_g,
                       coalesce(p_cod_minor, 0), coalesce(p_declared_minor, 0), null,
                       private.caller_pricing_tier());
end $function$;
