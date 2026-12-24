-- T-577 slice 1 (founder vision 24 Dec): walking couriers. Nearby residents apply to carry small
-- local orders on foot within a short radius of home; an admin approves or rejects. Approval
-- grants the 'walker' role at the delivery hub/outlet of their city. Job offers, proof of delivery
-- and earnings are later slices (ADR 0046); earnings are a money change that needs a founder
-- decision and a spec update first. No change to the parcel state machine or money rules.

create table public.walker_applications (
  id            uuid primary key default gen_random_uuid(),
  profile_id    uuid not null unique references public.profiles (id) on delete cascade,
  home_node_id  uuid not null references public.nodes (id) on delete restrict,
  city_id       uuid not null references public.cities (id) on delete restrict,
  area          text not null check (char_length(btrim(area)) between 2 and 80),
  -- Optional home pin from the phone (rounded to ~100 m); the radius is measured from here.
  home_lat      numeric(7, 3) check (home_lat is null or home_lat between 23 and 38),
  home_lng      numeric(7, 3) check (home_lng is null or home_lng between 60 and 78),
  radius_m      integer not null check (radius_m between 500 and 3000),
  -- ISO weekdays and hours in Pakistan time (to_hour 24 = midnight).
  work_days     smallint[] not null check (
    cardinality(work_days) between 1 and 7 and work_days <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[]
  ),
  from_hour     smallint not null check (from_hour between 0 and 23),
  to_hour       smallint not null check (to_hour between 1 and 24),
  cnic_last4    text not null check (cnic_last4 ~ '^[0-9]{4}$'),
  status        text not null default 'PENDING' check (status in ('PENDING', 'APPROVED', 'REJECTED')),
  reject_reason text check (reject_reason is null or char_length(reject_reason) between 5 and 500),
  reviewed_by   uuid references public.profiles (id),
  reviewed_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint walker_hours check (from_hour < to_hour),
  constraint walker_pin check ((home_lat is null) = (home_lng is null))
);
create index walker_applications_status_idx on public.walker_applications (status, created_at);
create index walker_applications_node_idx on public.walker_applications (home_node_id);
create index walker_applications_city_idx on public.walker_applications (city_id);
create index walker_applications_reviewer_idx on public.walker_applications (reviewed_by);

-- Row security on with no policy: nobody reads or writes the table directly; only the functions below.
alter table public.walker_applications enable row level security;
revoke all on public.walker_applications from public, anon, authenticated;

-- Apply (or apply again after a rejection). Same identity checks as rider and carrier applications.
create function public.apply_as_walker(
  p_full_name text, p_phone text, p_city uuid, p_area text, p_lat numeric, p_lng numeric,
  p_radius_m integer, p_days smallint[], p_from_hour smallint, p_to_hour smallint, p_cnic_last4 text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  node uuid;
  a public.walker_applications;
  days smallint[];
begin
  if me is null then
    raise exception 'SIGN_IN_REQUIRED' using errcode = 'insufficient_privilege';
  end if;
  select * into a from public.walker_applications where profile_id = me;
  if found and a.status in ('PENDING', 'APPROVED') then
    return jsonb_build_object('repeat', true, 'status', a.status);
  end if;
  if char_length(btrim(coalesce(p_full_name, ''))) not between 2 and 120 then
    raise exception 'NAME_REQUIRED' using errcode = 'check_violation';
  end if;
  if coalesce(p_phone, '') !~ '^\+923[0-9]{9}$' then
    raise exception 'PHONE_REQUIRED' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.profiles where phone = p_phone and id <> me) then
    raise exception 'PHONE_IN_USE' using errcode = 'check_violation';
  end if;
  if p_city is null or not exists (select 1 from public.cities where id = p_city) then
    raise exception 'CITY_REQUIRED' using errcode = 'check_violation';
  end if;
  if char_length(btrim(coalesce(p_area, ''))) not between 2 and 80 then
    raise exception 'AREA_REQUIRED' using errcode = 'check_violation';
  end if;
  if (p_lat is null) <> (p_lng is null)
     or (p_lat is not null and (p_lat not between 23 and 38 or p_lng not between 60 and 78)) then
    raise exception 'BAD_PIN' using errcode = 'check_violation';
  end if;
  if p_radius_m is null or p_radius_m not between 500 and 3000 then
    raise exception 'BAD_RADIUS' using errcode = 'check_violation';
  end if;
  select coalesce(array_agg(distinct d order by d), '{}') into days from unnest(p_days) d;
  if cardinality(days) = 0 or not days <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[] then
    raise exception 'DAYS_REQUIRED' using errcode = 'check_violation';
  end if;
  if p_from_hour is null or p_to_hour is null or p_from_hour not between 0 and 23
     or p_to_hour not between 1 and 24 or p_from_hour >= p_to_hour then
    raise exception 'BAD_HOURS' using errcode = 'check_violation';
  end if;
  if coalesce(p_cnic_last4, '') !~ '^[0-9]{4}$' then
    raise exception 'CNIC_REQUIRED' using errcode = 'check_violation';
  end if;
  node := private.delivery_node_for_city(p_city);
  if node is null then
    raise exception 'AREA_NOT_SERVED' using errcode = 'check_violation';
  end if;
  update public.profiles set full_name = btrim(p_full_name), phone = p_phone where id = me;
  insert into public.walker_applications as w
    (profile_id, home_node_id, city_id, area, home_lat, home_lng, radius_m, work_days, from_hour,
     to_hour, cnic_last4)
  values (me, node, p_city, btrim(p_area), round(p_lat, 3), round(p_lng, 3), p_radius_m, days,
          p_from_hour, p_to_hour, p_cnic_last4)
  on conflict (profile_id) do update
    set home_node_id = excluded.home_node_id, city_id = excluded.city_id, area = excluded.area,
        home_lat = excluded.home_lat, home_lng = excluded.home_lng, radius_m = excluded.radius_m,
        work_days = excluded.work_days, from_hour = excluded.from_hour, to_hour = excluded.to_hour,
        cnic_last4 = excluded.cnic_last4,
        status = 'PENDING', reject_reason = null, reviewed_by = null, reviewed_at = null,
        updated_at = now()
    where w.status = 'REJECTED'
  returning * into a;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'walker_applied', 'walker_application', a.id::text,
          jsonb_build_object('city', p_city, 'radius_m', p_radius_m, 'days', days,
                             'hours', jsonb_build_array(p_from_hour, p_to_hour)));
  return jsonb_build_object('repeat', false, 'status', a.status);
end $$;

-- The caller's own application, or null.
create function public.my_walker_application()
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'status', a.status, 'reason', a.reject_reason, 'city', c.name, 'area', a.area,
    'radius_m', a.radius_m, 'days', to_jsonb(a.work_days), 'from_hour', a.from_hour,
    'to_hour', a.to_hour, 'pinned', a.home_lat is not null, 'applied_at', a.created_at)
  from public.walker_applications a
  join public.cities c on c.id = a.city_id
  where a.profile_id = (select auth.uid())
$$;

-- Review queue for admins: pending first, then the latest decisions. The home pin is not shown.
create function public.walker_review_queue()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  return coalesce((
    select jsonb_agg(row_to_json(q) order by (q.status = 'PENDING') desc, q.created_at desc)
    from (
      select a.id, a.status, a.reject_reason, p.full_name, p.phone, c.name as city, a.area,
             a.radius_m, a.work_days as days, a.from_hour, a.to_hour,
             a.home_lat is not null as pinned, a.cnic_last4, a.created_at, a.reviewed_at
      from public.walker_applications a
      join public.profiles p on p.id = a.profile_id
      join public.cities c on c.id = a.city_id
      order by (a.status = 'PENDING') desc, a.created_at desc
      limit 200
    ) q), '[]'::jsonb);
end $$;

-- Approve (grants the walker role at the city's delivery hub/outlet) or reject with a reason.
create function public.review_walker(p_application uuid, p_approve boolean, p_reason text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  a public.walker_applications;
begin
  if not private.is_admin() then
    raise exception 'ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  select * into a from public.walker_applications where id = p_application for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'no_data_found';
  end if;
  if a.profile_id = me then
    raise exception 'OWN_APPLICATION' using errcode = 'insufficient_privilege';
  end if;
  if a.status <> 'PENDING' then
    raise exception 'NOT_PENDING' using errcode = 'check_violation';
  end if;
  if not coalesce(p_approve, false) and char_length(btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'REASON_REQUIRED' using errcode = 'check_violation';
  end if;
  update public.walker_applications
     set status = case when p_approve then 'APPROVED' else 'REJECTED' end,
         reject_reason = case when p_approve then null else btrim(p_reason) end,
         reviewed_by = me, reviewed_at = now(), updated_at = now()
   where id = a.id;
  if p_approve then
    insert into public.role_assignments (profile_id, role, node_id, granted_by)
    values (a.profile_id, 'walker'::public.app_role, a.home_node_id, me)
    on conflict do nothing;
  end if;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, case when p_approve then 'walker_approved' else 'walker_rejected' end,
          'walker_application', a.id::text,
          jsonb_build_object('profile', a.profile_id, 'reason', case when p_approve then null else btrim(p_reason) end));
  return jsonb_build_object('status', case when p_approve then 'APPROVED' else 'REJECTED' end);
end $$;

revoke all on function public.apply_as_walker(text, text, uuid, text, numeric, numeric, integer, smallint[], smallint, smallint, text),
  public.my_walker_application(), public.walker_review_queue(),
  public.review_walker(uuid, boolean, text) from public, anon;
grant execute on function public.apply_as_walker(text, text, uuid, text, numeric, numeric, integer, smallint[], smallint, smallint, text),
  public.my_walker_application(), public.walker_review_queue(),
  public.review_walker(uuid, boolean, text) to authenticated;
