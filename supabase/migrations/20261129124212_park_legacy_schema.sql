-- Park the hand-built prototype schema (see docs/db-audit.md) in a private `legacy`
-- schema instead of dropping it. It is not exposed through the API, keeps the old
-- design available for reference, and can be dropped later in one statement:
--   drop schema legacy cascade;

create schema if not exists legacy;
revoke all on schema legacy from public, anon, authenticated;

-- Private schema for helper functions used by RLS policies and triggers.
-- Not exposed through PostgREST.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

-- Keep the event trigger that auto-enables RLS on every new table, but move its
-- function out of the public API.
-- (Guarded: a fresh database built from these migrations has no prototype objects.)
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    alter function public.rls_auto_enable() set schema private;
    alter function private.rls_auto_enable() set search_path = '';
  end if;
end $$;

do $$
declare
  r record;
begin
  for r in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I set schema legacy', r.tablename);
  end loop;

  for r in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
  loop
    execute format('alter function %s set schema legacy', r.sig);
  end loop;

  for r in
    select t.typname from pg_type t join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typtype = 'e'
  loop
    execute format('alter type public.%I set schema legacy', r.typname);
  end loop;
end $$;
