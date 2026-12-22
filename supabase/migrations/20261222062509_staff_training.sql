-- T-200: hands-on training checks before the pilot. A trainer (admin or hub manager) records
-- that a person passed a role's SOP card; the record is kept and audited.
create table public.staff_training (
  id          bigint generated always as identity primary key,
  profile_id  uuid not null references public.profiles (id),
  card        text not null check (card in ('hub_origin', 'hub_destination', 'counter', 'rider', 'hub_manager', 'finance')),
  passed      boolean not null,
  notes       text check (notes is null or char_length(notes) <= 500),
  checked_by  uuid not null references public.profiles (id),
  checked_at  timestamptz not null default now(),
  check (checked_by <> profile_id)
);
create index staff_training_profile_idx on public.staff_training (profile_id, card, checked_at desc);
alter table public.staff_training enable row level security;
create policy staff_training_read on public.staff_training for select to authenticated using (
  profile_id = (select auth.uid())
  or (select private.has_any_role(array['super_admin', 'admin', 'hub_manager']::public.app_role[])));
grant select on public.staff_training to authenticated;

create function public.record_training_check(p_profile uuid, p_card text, p_passed boolean, p_notes text default null)
returns text language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_any_role(array['super_admin', 'admin', 'hub_manager']::public.app_role[]) then
    raise exception 'TRAINER_ONLY' using errcode = 'insufficient_privilege';
  end if;
  if p_profile = (select auth.uid()) then return 'self'; end if;
  if p_card not in ('hub_origin', 'hub_destination', 'counter', 'rider', 'hub_manager', 'finance') then return 'card'; end if;
  if not exists (select 1 from public.profiles where id = p_profile) then return 'not_found'; end if;
  insert into public.staff_training (profile_id, card, passed, notes, checked_by)
  values (p_profile, p_card, coalesce(p_passed, false), nullif(trim(coalesce(p_notes, '')), ''), (select auth.uid()));
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values ((select auth.uid()), 'staff.training_check', 'profile', p_profile::text,
    jsonb_build_object('card', p_card, 'passed', coalesce(p_passed, false)));
  return 'ok';
end $$;
revoke all on function public.record_training_check(uuid, text, boolean, text) from public, anon;
grant execute on function public.record_training_check(uuid, text, boolean, text) to authenticated;

-- Who still needs which card: people with a staff or rider role and their latest result per card.
create function public.training_status() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_any_role(array['super_admin', 'admin', 'hub_manager']::public.app_role[]) then
    raise exception 'TRAINER_ONLY' using errcode = 'insufficient_privilege';
  end if;
  return coalesce((select jsonb_agg(x order by x ->> 'name') from (
    select jsonb_build_object('profile_id', p.id, 'name', p.full_name,
      'is_rider', exists (select 1 from public.riders r where r.profile_id = p.id),
      'roles', (select jsonb_agg(distinct ra.role) from public.role_assignments ra
                where ra.profile_id = p.id and ra.revoked_at is null
                  and ra.role in ('hub_staff', 'hub_manager', 'counter_agent', 'rider', 'finance')),
      'results', coalesce((select jsonb_object_agg(t.card, jsonb_build_object('passed', t.passed, 'at', t.checked_at))
                  from (select distinct on (card) card, passed, checked_at from public.staff_training
                        where profile_id = p.id order by card, checked_at desc, id desc) t), '{}'::jsonb)) x
    from public.profiles p
    where exists (select 1 from public.role_assignments ra where ra.profile_id = p.id and ra.revoked_at is null
                  and ra.role in ('hub_staff', 'hub_manager', 'counter_agent', 'rider', 'finance'))
       or exists (select 1 from public.riders r where r.profile_id = p.id)) q), '[]'::jsonb);
end $$;
revoke all on function public.training_status() from public, anon;
grant execute on function public.training_status() to authenticated;
