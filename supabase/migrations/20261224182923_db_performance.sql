-- T-550: database performance fixes from the Supabase advisors (deferred in T-204).
-- No business rule, state machine or money change: same rows visible, same writes allowed.

-- 1. Index every foreign key in public and private that has no index starting with its
--    columns (advisor "unindexed_foreign_keys"). Done generically so tables added today, and
--    any later ones, are covered when this runs. Index names are deterministic.
do $$
declare
  r record;
  cols text;
  idx text;
begin
  for r in
    select c.conname, c.conrelid, n.nspname, t.relname, c.conkey
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where c.contype = 'f'
      and n.nspname in ('public', 'private')
      and t.relkind = 'r'
      and not exists (
        select 1 from pg_index i
        where i.indrelid = c.conrelid
          and (i.indkey::int2[])[0:array_length(c.conkey, 1) - 1] = c.conkey
      )
  loop
    select string_agg(quote_ident(a.attname), ', ' order by k.ord)
      into cols
    from unnest(r.conkey) with ordinality k(attnum, ord)
    join pg_attribute a on a.attrelid = r.conrelid and a.attnum = k.attnum;
    idx := left(r.relname || '_' || replace(replace(cols, '"', ''), ', ', '_'), 50)
           || '_fk_' || substr(md5(r.conname), 1, 6);
    execute format('create index if not exists %I on %I.%I (%s)', idx, r.nspname, r.relname, cols);
  end loop;
end
$$;

-- 2. One SELECT policy per table instead of two permissive ones (advisor
--    "multiple_permissive_policies"). Permissive policies are OR-ed, so each merged policy is
--    the OR of the two it replaces.
drop policy job_offers_read on public.job_offers;
drop policy job_offers_requester_counters on public.job_offers;
create policy job_offers_read on public.job_offers for select to authenticated using (
  rider_id = (select auth.uid())
  or (select private.is_admin())
  or (response = 'COUNTERED' and request_id in (select private.my_requested_pickup_ids()))
);

drop policy seller_pickups_read on public.seller_pickups;
drop policy seller_pickups_rider_read on public.seller_pickups;
create policy seller_pickups_read on public.seller_pickups for select to authenticated using (
  seller_id in (select private.my_seller_ids())
  or (select private.has_any_role(array['super_admin', 'admin']::public.app_role[]))
  or assigned_rider_id = (select auth.uid())
);

-- The "write" policies were FOR ALL, so they also granted SELECT. Every reader they let in is
-- already let in by the matching read policy (admins see every rule set, hence every rate;
-- tax rules are readable by all), so they become INSERT / UPDATE / DELETE with the same
-- conditions and SELECT stays with the read policy alone.
drop policy rule_sets_write on public.pricing_rule_sets;
create policy rule_sets_insert on public.pricing_rule_sets for insert to authenticated
  with check ((select private.has_any_role(array['super_admin', 'admin']::public.app_role[])) and status = 'DRAFT');
create policy rule_sets_update on public.pricing_rule_sets for update to authenticated
  using ((select private.has_any_role(array['super_admin', 'admin']::public.app_role[])))
  with check ((select private.has_any_role(array['super_admin', 'admin']::public.app_role[])) and status = 'DRAFT');
create policy rule_sets_delete on public.pricing_rule_sets for delete to authenticated
  using ((select private.has_any_role(array['super_admin', 'admin']::public.app_role[])));

drop policy rates_write on public.pricing_rates;
create policy rates_insert on public.pricing_rates for insert to authenticated
  with check ((select private.has_any_role(array['super_admin', 'admin']::public.app_role[])));
create policy rates_update on public.pricing_rates for update to authenticated
  using ((select private.has_any_role(array['super_admin', 'admin']::public.app_role[])))
  with check ((select private.has_any_role(array['super_admin', 'admin']::public.app_role[])));
create policy rates_delete on public.pricing_rates for delete to authenticated
  using ((select private.has_any_role(array['super_admin', 'admin']::public.app_role[])));

drop policy tax_write on public.tax_rules;
create policy tax_insert on public.tax_rules for insert to authenticated
  with check ((select private.has_any_role(array['super_admin', 'finance']::public.app_role[])));
create policy tax_update on public.tax_rules for update to authenticated
  using ((select private.has_any_role(array['super_admin', 'finance']::public.app_role[])))
  with check ((select private.has_any_role(array['super_admin', 'finance']::public.app_role[])));
create policy tax_delete on public.tax_rules for delete to authenticated
  using ((select private.has_any_role(array['super_admin', 'finance']::public.app_role[])));

-- 3. auth.uid() evaluated once per query, not per row (advisor "auth_rls_initplan"). Only the
--    parked prototype table legacy.profiles is flagged; it exists on production only.
do $$
begin
  if exists (select 1 from pg_policies where schemaname = 'legacy' and tablename = 'profiles'
             and policyname = 'profiles_select') then
    execute $p$alter policy profiles_select on legacy.profiles
      using (user_id = (select auth.uid()) or legacy.get_my_role() = 'admin')$p$;
  end if;
  if exists (select 1 from pg_policies where schemaname = 'legacy' and tablename = 'profiles'
             and policyname = 'profiles_update') then
    execute $p$alter policy profiles_update on legacy.profiles
      using (user_id = (select auth.uid()) or legacy.get_my_role() = 'admin')$p$;
  end if;
end
$$;
