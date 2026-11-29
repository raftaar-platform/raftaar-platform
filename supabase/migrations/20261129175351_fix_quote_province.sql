-- T-025 fix: rename the province variable that clashed with tax_rules.province.
create or replace function private.quote(
  p_country char(2), p_service public.service_type, p_origin_city uuid, p_destination_city uuid,
  p_weight_g int, p_cod_minor bigint, p_declared_minor bigint, p_rule_set uuid default null
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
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

  -- most specific match wins: exact route, then origin only, then destination only, then any
  select * into r from public.pricing_rates x
  where x.rule_set_id = rs.id and x.service = p_service
    and (x.origin_city_id is null or x.origin_city_id = p_origin_city)
    and (x.destination_city_id is null or x.destination_city_id = p_destination_city)
    and p_weight_g > x.weight_from_g and p_weight_g <= x.weight_to_g
  order by (x.origin_city_id is not null)::int + (x.destination_city_id is not null)::int desc
  limit 1;
  if r.id is null then
    -- above the heaviest slab: use the heaviest slab plus per-kg charge
    select * into r from public.pricing_rates x
    where x.rule_set_id = rs.id and x.service = p_service
      and (x.origin_city_id is null or x.origin_city_id = p_origin_city)
      and (x.destination_city_id is null or x.destination_city_id = p_destination_city)
      and p_weight_g > x.weight_to_g
    order by x.weight_to_g desc,
             (x.origin_city_id is not null)::int + (x.destination_city_id is not null)::int desc
    limit 1;
    if r.id is null then
      raise exception 'NO_RATE for % at % g', p_service, p_weight_g using errcode = 'no_data_found';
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
    'rule_set_id', rs.id, 'rule_set_version', rs.version, 'currency', cur,
    'delivery_fee_minor', fee, 'cod_fee_minor', cod_fee, 'insurance_minor', insurance,
    'tax_bps', tax_bps, 'tax_minor', tax, 'total_minor', taxable + tax);
end $$;
