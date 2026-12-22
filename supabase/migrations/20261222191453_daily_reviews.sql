-- T-203: the daily KPI and incident review during the pilot. One record per Pakistan day:
-- who reviewed it, the KPI numbers at that moment, open incidents, notes and actions.
create table public.daily_reviews (
  review_date     date primary key,
  reviewed_by     uuid not null references public.profiles (id),
  reviewed_at     timestamptz not null default now(),
  kpi             jsonb not null,
  open_incidents  int not null,
  notes           text check (notes is null or char_length(notes) <= 2000),
  actions         text check (actions is null or char_length(actions) <= 2000)
);
alter table public.daily_reviews enable row level security;
create policy daily_reviews_read on public.daily_reviews for select to authenticated
  using ((select private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[])));
grant select on public.daily_reviews to authenticated;

-- Saves (or updates) the review of a past or current day with a fresh KPI snapshot.
create function public.record_daily_review(p_day date, p_notes text default null, p_actions text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare v_kpi jsonb; v_open int;
begin
  if not private.has_any_role(array['super_admin', 'admin']::public.app_role[]) then
    raise exception 'ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  if p_day is null or p_day > private.pk_now()::date or p_day < private.pk_now()::date - 30 then return 'date'; end if;
  v_kpi := public.kpi_summary(p_day, p_day);
  select count(*) into v_open from public.incidents where status <> 'CLOSED';
  insert into public.daily_reviews (review_date, reviewed_by, kpi, open_incidents, notes, actions)
  values (p_day, (select auth.uid()), v_kpi, v_open,
          nullif(trim(coalesce(p_notes, '')), ''), nullif(trim(coalesce(p_actions, '')), ''))
  on conflict (review_date) do update set reviewed_by = excluded.reviewed_by, reviewed_at = now(),
    kpi = excluded.kpi, open_incidents = excluded.open_incidents, notes = excluded.notes, actions = excluded.actions;
  insert into public.audit_log (actor_id, action, entity_type, entity_id)
  values ((select auth.uid()), 'pilot.daily_review', 'daily_review', p_day::text);
  return 'ok';
end $$;
revoke all on function public.record_daily_review(date, text, text) from public, anon;
grant execute on function public.record_daily_review(date, text, text) to authenticated;
