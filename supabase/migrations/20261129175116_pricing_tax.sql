-- T-025: versioned pricing and tax rules.
--
-- Prices live in rule sets. A rule set is edited while DRAFT, approved by a second
-- admin (maker-checker), then becomes ACTIVE from its effective date. Active and
-- retired sets are frozen. Every parcel stores the rule set and price breakdown it was
-- booked with, so a later rate change never alters a booked parcel's price.
-- Tax rules carry their official source link and validity dates; no rate is assumed.

create type public.rule_set_status as enum ('DRAFT', 'ACTIVE', 'RETIRED');

create table public.pricing_rule_sets (
  id              uuid primary key default gen_random_uuid(),
  country_code    char(2) not null references public.countries (code),
  version         int not null,
  name            text not null,
  status          public.rule_set_status not null default 'DRAFT',
  effective_from  timestamptz,
  created_by      uuid references public.profiles (id),
  approved_by     uuid references public.profiles (id),
  approved_at     timestamptz,
  retired_at      timestamptz,
  created_at      timestamptz not null default now(),
  unique (country_code, version),
  constraint active_is_approved check (status = 'DRAFT' or (approved_by is not null and effective_from is not null))
);
create unique index pricing_one_active_per_country on public.pricing_rule_sets (country_code) where status = 'ACTIVE';

create table public.pricing_rates (
  id                     uuid primary key default gen_random_uuid(),
  rule_set_id            uuid not null references public.pricing_rule_sets (id) on delete cascade,
  service                public.service_type not null,
  origin_city_id         uuid references public.cities (id),   -- null = any
  destination_city_id    uuid references public.cities (id),   -- null = any
  weight_from_g          int not null check (weight_from_g >= 0),
  weight_to_g            int not null check (weight_to_g > weight_from_g),
  base_minor             bigint not null check (base_minor >= 0),
  per_extra_kg_minor     bigint not null default 0 check (per_extra_kg_minor >= 0),
  cod_fee_bps            int not null default 0 check (cod_fee_bps between 0 and 2000),
  cod_fee_min_minor      bigint not null default 0 check (cod_fee_min_minor >= 0),
  insurance_bps          int not null default 0 check (insurance_bps between 0 and 1000)
);
create index pricing_rates_lookup_idx on public.pricing_rates (rule_set_id, service, weight_from_g);

create table public.tax_rules (
  id              uuid primary key default gen_random_uuid(),
  country_code    char(2) not null references public.countries (code),
  province        text,                         -- null = whole country
  name            text not null,
  rate_bps        int not null check (rate_bps between 0 and 5000),
  applies_to      text not null default 'service_fees' check (applies_to in ('service_fees')),
  effective_from  date not null,
  effective_to    date,
  source_url      text not null check (source_url ~ '^https://'),
  notes           text,
  created_by      uuid references public.profiles (id),
  created_at      timestamptz not null default now(),
  check (effective_to is null or effective_to > effective_from)
);
comment on table public.tax_rules is
  'Entered by finance from official notifications (source_url required). No rate is seeded.';

create table public.promotions (
  id             uuid primary key default gen_random_uuid(),
  country_code   char(2) not null references public.countries (code),
  code           text not null unique check (code ~ '^[A-Z0-9]{4,20}$'),
  discount_bps   int not null check (discount_bps between 1 and 5000),
  max_uses       int check (max_uses > 0),
  valid_from     timestamptz not null,
  valid_to       timestamptz not null check (valid_to > valid_from),
  active         boolean not null default false,
  created_at     timestamptz not null default now()
);
comment on table public.promotions is 'Placeholder for FL-34 rewards; not applied to prices yet.';

-- Booked parcels keep the rule set and the exact price breakdown they were quoted.
alter table public.parcels add column pricing_rule_set_id uuid references public.pricing_rule_sets (id);
alter table public.parcels add column price_breakdown jsonb;

-- Frozen once active or retired.
create function private.pricing_rates_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  st public.rule_set_status;
begin
  select status into st from public.pricing_rule_sets where id = coalesce(new.rule_set_id, old.rule_set_id);
  if st <> 'DRAFT' then
    raise exception 'RULE_SET_FROZEN: only DRAFT rule sets can be edited' using errcode = 'check_violation';
  end if;
  return coalesce(new, old);
end $$;
create trigger pricing_rates_guard before insert or update or delete on public.pricing_rates
  for each row execute function private.pricing_rates_guard();

create function private.pricing_rule_sets_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.status <> 'DRAFT' then
      raise exception 'RULE_SET_FROZEN: active or retired sets cannot be deleted' using errcode = 'check_violation';
    end if;
    return old;
  end if;
  if old.status = 'RETIRED' then
    raise exception 'RULE_SET_FROZEN: retired sets cannot change' using errcode = 'check_violation';
  end if;
  if old.status = 'ACTIVE' and (new.status <> 'RETIRED' or new.version <> old.version
      or new.effective_from <> old.effective_from or new.country_code <> old.country_code) then
    raise exception 'RULE_SET_FROZEN: an active set can only be retired' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger pricing_rule_sets_guard before update or delete on public.pricing_rule_sets
  for each row execute function private.pricing_rule_sets_guard();

-- Banker's rounding helper already exists: private.percent_of_minor(amount, bps)

-- Quote a parcel price from the ACTIVE rule set (or a given one).
create function private.quote(
  p_country char(2), p_service public.service_type, p_origin_city uuid, p_destination_city uuid,
  p_weight_g int, p_cod_minor bigint, p_declared_minor bigint, p_rule_set uuid default null
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  rs public.pricing_rule_sets%rowtype;
  r public.pricing_rates%rowtype;
  extra_kg int;
  fee bigint; cod_fee bigint; insurance bigint; taxable bigint; tax bigint := 0;
  tax_bps int := 0; province text; cur char(3);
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

  select c.province into province from public.cities c where c.id = p_origin_city;
  select coalesce(sum(t.rate_bps), 0) into tax_bps from public.tax_rules t
  where t.country_code = p_country
    and (t.province is null or t.province = province)
    and t.effective_from <= current_date and (t.effective_to is null or t.effective_to > current_date);
  tax := private.percent_of_minor(taxable, tax_bps);
  select currency into cur from public.countries where code = p_country;

  return jsonb_build_object(
    'rule_set_id', rs.id, 'rule_set_version', rs.version, 'currency', cur,
    'delivery_fee_minor', fee, 'cod_fee_minor', cod_fee, 'insurance_minor', insurance,
    'tax_bps', tax_bps, 'tax_minor', tax, 'total_minor', taxable + tax);
end $$;

-- Public quote for signed-in users (seller portal, counter, pickup screen).
create function public.quote_price(
  p_service public.service_type, p_origin_city uuid, p_destination_city uuid,
  p_weight_g int, p_cod_minor bigint default 0, p_declared_minor bigint default 0
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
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
                       coalesce(p_cod_minor, 0), coalesce(p_declared_minor, 0));
end $$;

-- Activation with maker-checker: the approver cannot be the creator.
create function public.activate_rule_set(p_rule_set uuid, p_effective_from timestamptz default now())
returns public.pricing_rule_sets
language plpgsql security definer set search_path = '' as $$
declare
  rs public.pricing_rule_sets%rowtype;
begin
  if not private.has_any_role(array['super_admin', 'admin']::public.app_role[]) then
    raise exception 'ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  select * into rs from public.pricing_rule_sets where id = p_rule_set for update;
  if not found or rs.status <> 'DRAFT' then
    raise exception 'RULE_SET_NOT_DRAFT' using errcode = 'check_violation';
  end if;
  if rs.created_by = (select auth.uid()) then
    raise exception 'MAKER_CHECKER: the creator cannot activate their own rule set' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.pricing_rates where rule_set_id = rs.id) then
    raise exception 'RULE_SET_EMPTY' using errcode = 'check_violation';
  end if;
  update public.pricing_rule_sets set status = 'RETIRED', retired_at = now()
  where country_code = rs.country_code and status = 'ACTIVE';
  update public.pricing_rule_sets
  set status = 'ACTIVE', approved_by = (select auth.uid()), approved_at = now(), effective_from = p_effective_from
  where id = rs.id returning * into rs;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values ((select auth.uid()), 'pricing_activated', 'pricing_rule_set', rs.id::text,
          jsonb_build_object('country', rs.country_code, 'version', rs.version));
  return rs;
end $$;

revoke all on function private.quote(char, public.service_type, uuid, uuid, int, bigint, bigint, uuid) from public, anon, authenticated;
revoke all on function public.quote_price(public.service_type, uuid, uuid, int, bigint, bigint),
  public.activate_rule_set(uuid, timestamptz) from public, anon;
grant execute on function public.quote_price(public.service_type, uuid, uuid, int, bigint, bigint),
  public.activate_rule_set(uuid, timestamptz) to authenticated;

-- RLS: everyone signed in can read active prices and tax rules; drafts and promotions
-- are admin/finance only. Writes go through admins (direct insert allowed for admins).
alter table public.pricing_rule_sets enable row level security;
alter table public.pricing_rates     enable row level security;
alter table public.tax_rules         enable row level security;
alter table public.promotions        enable row level security;

grant select on public.pricing_rule_sets, public.pricing_rates, public.tax_rules, public.promotions to authenticated;
grant insert, update, delete on public.pricing_rule_sets, public.pricing_rates, public.tax_rules, public.promotions to authenticated;

create policy rule_sets_read on public.pricing_rule_sets for select to authenticated using (
  status = 'ACTIVE' or (select private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[]))
);
create policy rule_sets_write on public.pricing_rule_sets for all to authenticated
  using ((select private.has_any_role(array['super_admin', 'admin']::public.app_role[])))
  with check ((select private.has_any_role(array['super_admin', 'admin']::public.app_role[])) and status = 'DRAFT');
create policy rates_read on public.pricing_rates for select to authenticated using (
  rule_set_id in (select id from public.pricing_rule_sets)
);
create policy rates_write on public.pricing_rates for all to authenticated
  using ((select private.has_any_role(array['super_admin', 'admin']::public.app_role[])))
  with check ((select private.has_any_role(array['super_admin', 'admin']::public.app_role[])));
create policy tax_read on public.tax_rules for select to authenticated using (true);
create policy tax_write on public.tax_rules for all to authenticated
  using ((select private.has_any_role(array['super_admin', 'finance']::public.app_role[])))
  with check ((select private.has_any_role(array['super_admin', 'finance']::public.app_role[])));
create policy promotions_admin on public.promotions for all to authenticated
  using ((select private.has_any_role(array['super_admin', 'admin']::public.app_role[])))
  with check ((select private.has_any_role(array['super_admin', 'admin']::public.app_role[])));
