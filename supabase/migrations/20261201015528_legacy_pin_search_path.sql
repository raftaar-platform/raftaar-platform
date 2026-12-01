-- T-102: Supabase security advisor flagged functions in the parked `legacy` schema (old
-- project, no app access, see park_legacy_schema) with a mutable search_path. Pin it on
-- whatever legacy functions exist; a fresh database has none, so this is a no-op there.
do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'legacy'
      and (p.proconfig is null
           or not exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%'))
  loop
    execute format('alter function %s set search_path = legacy, public, pg_catalog', f.sig);
  end loop;
end $$;
