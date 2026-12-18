-- T-145 (ADR 0029): pricing admin — copy a rate list into a new draft, edit draft rows, preview
-- against the live list, delete a draft, and roll back by drafting an earlier list again.
-- Maker-checker is unchanged: a different admin activates (activate_rule_set). Booked parcels keep
-- their frozen price (T-025). Rules for rows mirror packages/domain/src/pricing-change.ts.

alter table public.pricing_rule_sets
  add column source_rule_set_id uuid references public.pricing_rule_sets (id),
  add column note text check (note is null or char_length(note) <= 500);

-- Activation took effect at once but accepted a future date, leaving no live list until then.
-- Only "now" is accepted; schedule by activating on the day.
create or replace function public.activate_rule_set(p_rule_set uuid, p_effective_from timestamptz default now())
returns public.pricing_rule_sets
language plpgsql security definer set search_path = '' as $$
declare
  rs public.pricing_rule_sets%rowtype;
begin
  if not private.has_any_role(array['super_admin', 'admin']::public.app_role[]) then
    raise exception 'ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  if p_effective_from > now() + interval '1 minute' then
    raise exception 'FUTURE_START_NOT_SUPPORTED' using errcode = 'check_violation';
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
  set status = 'ACTIVE', approved_by = (select auth.uid()), approved_at = now(), effective_from = least(p_effective_from, now())
  where id = rs.id returning * into rs;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values ((select auth.uid()), 'pricing_activated', 'pricing_rule_set', rs.id::text,
          jsonb_build_object('country', rs.country_code, 'version', rs.version, 'source', rs.source_rule_set_id));
  return rs;
end $$;

create function private.require_pricing_admin() returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_any_role(array['super_admin', 'admin']::public.app_role[]) then
    raise exception 'ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  return (select auth.uid());
end $$;

-- Copy any list (live, retired or draft) into a new draft. Copying a retired list is a rollback.
create function public.clone_rule_set(p_source uuid, p_name text, p_note text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_pricing_admin();
  src public.pricing_rule_sets;
  nid uuid;
  nm text := btrim(coalesce(p_name, ''));
begin
  select * into src from public.pricing_rule_sets where id = p_source;
  if not found then raise exception 'NOT_FOUND' using errcode = 'no_data_found'; end if;
  if char_length(nm) < 3 or char_length(nm) > 120 then raise exception 'NAME' using errcode = 'check_violation'; end if;
  if exists (select 1 from public.pricing_rule_sets where country_code = src.country_code and status = 'DRAFT') then
    raise exception 'DRAFT_EXISTS' using errcode = 'check_violation';
  end if;
  insert into public.pricing_rule_sets (country_code, version, name, status, created_by, source_rule_set_id, note)
  values (src.country_code,
          (select coalesce(max(version), 0) + 1 from public.pricing_rule_sets where country_code = src.country_code),
          nm, 'DRAFT', me, src.id, nullif(btrim(coalesce(p_note, '')), ''))
  returning id into nid;
  insert into public.pricing_rates (rule_set_id, tier, service, origin_city_id, destination_city_id, weight_from_g,
    weight_to_g, base_minor, per_extra_kg_minor, cod_fee_bps, cod_fee_min_minor, insurance_bps)
  select nid, tier, service, origin_city_id, destination_city_id, weight_from_g, weight_to_g, base_minor,
    per_extra_kg_minor, cod_fee_bps, cod_fee_min_minor, insurance_bps
  from public.pricing_rates where rule_set_id = src.id;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, case when src.status = 'RETIRED' then 'pricing_rollback_drafted' else 'pricing_draft_copied' end,
    'pricing_rule_set', nid::text, jsonb_build_object('source', src.id, 'source_version', src.version));
  return nid;
end $$;

-- Edit one row of a draft; the creator's edits keep them the maker, so they still cannot activate it.
create function public.update_draft_rate(
  p_rate uuid, p_base_minor bigint, p_per_extra_kg_minor bigint, p_cod_fee_bps int, p_cod_fee_min_minor bigint
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_pricing_admin();
  r public.pricing_rates;
  st public.rule_set_status;
  v_by uuid;
begin
  select * into r from public.pricing_rates where id = p_rate for update;
  if not found then return 'not_found'; end if;
  select status, created_by into st, v_by from public.pricing_rule_sets where id = r.rule_set_id;
  if st <> 'DRAFT' then return 'not_draft'; end if;
  if p_base_minor is null or p_base_minor < 0 or p_base_minor > 10000000 then return 'base'; end if;
  if p_per_extra_kg_minor is null or p_per_extra_kg_minor < 0 or p_per_extra_kg_minor > 10000000 then return 'extra'; end if;
  if p_cod_fee_bps is null or p_cod_fee_bps < 0 or p_cod_fee_bps > 2000 then return 'cod_bps'; end if;
  if p_cod_fee_min_minor is null or p_cod_fee_min_minor < 0 or p_cod_fee_min_minor > 1000000 then return 'cod_min'; end if;
  update public.pricing_rates set base_minor = p_base_minor, per_extra_kg_minor = p_per_extra_kg_minor,
    cod_fee_bps = p_cod_fee_bps, cod_fee_min_minor = p_cod_fee_min_minor
  where id = r.id;
  -- Whoever edits a draft becomes its maker, so a different admin must activate it.
  update public.pricing_rule_sets set created_by = me where id = r.rule_set_id and created_by is distinct from me;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, old_value, new_value)
  values (me, 'pricing_draft_edited', 'pricing_rate', r.id::text,
    jsonb_build_object('base', r.base_minor, 'extra', r.per_extra_kg_minor, 'cod_bps', r.cod_fee_bps, 'cod_min', r.cod_fee_min_minor),
    jsonb_build_object('base', p_base_minor, 'extra', p_per_extra_kg_minor, 'cod_bps', p_cod_fee_bps, 'cod_min', p_cod_fee_min_minor));
  return 'ok';
end $$;

create function public.delete_draft_rule_set(p_rule_set uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_pricing_admin();
  rs public.pricing_rule_sets;
begin
  select * into rs from public.pricing_rule_sets where id = p_rule_set for update;
  if not found then return 'not_found'; end if;
  if rs.status <> 'DRAFT' then return 'not_draft'; end if;
  if exists (select 1 from public.parcels where pricing_rule_set_id = rs.id) then return 'in_use'; end if;
  delete from public.pricing_rates where rule_set_id = rs.id;
  delete from public.pricing_rule_sets where id = rs.id;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, old_value)
  values (me, 'pricing_draft_deleted', 'pricing_rule_set', rs.id::text, jsonb_build_object('version', rs.version, 'name', rs.name));
  return 'ok';
end $$;

-- Side by side: sample prices from a list against the live list (before tax), for each tier,
-- service and weight. Same-city sample in Islamabad, other-city sample Islamabad to Multan.
create function public.preview_rule_set(p_rule_set uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  rs public.pricing_rule_sets;
  live uuid;
  isb uuid;
  mux uuid;
  v_out jsonb := '[]'::jsonb;
  t public.pricing_tier;
  s public.service_type;
  w int;
  dq jsonb;
  lq jsonb;
begin
  if not private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[]) then
    raise exception 'ADMIN_OR_FINANCE_ONLY' using errcode = 'insufficient_privilege';
  end if;
  select * into rs from public.pricing_rule_sets where id = p_rule_set;
  if not found then return null; end if;
  select id into live from public.pricing_rule_sets where country_code = rs.country_code and status = 'ACTIVE';
  select id into isb from public.cities where country_code = rs.country_code and name = 'Islamabad';
  select id into mux from public.cities where country_code = rs.country_code and name = 'Multan';
  foreach t in array array['walk_in', 'account']::public.pricing_tier[] loop
    foreach s in array array['intra_city', 'inter_city']::public.service_type[] loop
      foreach w in array array[500, 1000, 2000, 5000] loop
        begin
          dq := private.quote(rs.country_code, s, isb, case when s = 'intra_city' then isb else mux end, w, 0, 0, rs.id, t);
        exception when others then dq := null; end;
        lq := null;
        if live is not null then
          begin
            lq := private.quote(rs.country_code, s, isb, case when s = 'intra_city' then isb else mux end, w, 0, 0, live, t);
          exception when others then lq := null; end;
        end if;
        v_out := v_out || jsonb_build_object('tier', t, 'service', s, 'weight_g', w,
          'price_minor', (dq ->> 'delivery_fee_minor')::bigint, 'live_minor', (lq ->> 'delivery_fee_minor')::bigint);
      end loop;
    end loop;
  end loop;
  return v_out;
end $$;

revoke all on function private.require_pricing_admin() from public, anon, authenticated;
revoke all on function public.clone_rule_set(uuid, text, text), public.update_draft_rate(uuid, bigint, bigint, int, bigint),
  public.delete_draft_rule_set(uuid), public.preview_rule_set(uuid) from public, anon;
grant execute on function public.clone_rule_set(uuid, text, text), public.update_draft_rate(uuid, bigint, bigint, int, bigint),
  public.delete_draft_rule_set(uuid), public.preview_rule_set(uuid) to authenticated;
