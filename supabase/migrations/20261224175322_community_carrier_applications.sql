-- T-300 slice 1: community carriers (everyday travellers who carry parcels between cities) apply
-- online; an admin approves or rejects. Approval grants the existing 'community_carrier' role at
-- the hub of the city they start from. Route offers, tamper bags, live location and payment after
-- hub scan are later slices (ADR 0042). No change to the parcel state machine or money rules.

create table public.community_carrier_applications (
  id            uuid primary key default gen_random_uuid(),
  profile_id    uuid not null unique references public.profiles (id) on delete cascade,
  home_node_id  uuid not null references public.nodes (id) on delete restrict,
  from_city_id  uuid not null references public.cities (id) on delete restrict,
  to_city_id    uuid not null references public.cities (id) on delete restrict,
  -- ISO weekdays the person usually travels: 1 = Monday ... 7 = Sunday.
  travel_days   smallint[] not null check (
    cardinality(travel_days) between 1 and 7 and travel_days <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[]
  ),
  travel_mode   text not null check (travel_mode in ('bus', 'van', 'car', 'train', 'motorcycle', 'air')),
  -- Only the last four CNIC digits, as rider KYC stores (document photos come with slice 2).
  cnic_last4    text not null check (cnic_last4 ~ '^[0-9]{4}$'),
  status        text not null default 'PENDING' check (status in ('PENDING', 'APPROVED', 'REJECTED')),
  reject_reason text check (reject_reason is null or char_length(reject_reason) between 5 and 500),
  reviewed_by   uuid references public.profiles (id),
  reviewed_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint community_carrier_route check (from_city_id <> to_city_id)
);
create index community_carrier_applications_status_idx
  on public.community_carrier_applications (status, created_at);
create index community_carrier_applications_node_idx on public.community_carrier_applications (home_node_id);
create index community_carrier_applications_from_idx on public.community_carrier_applications (from_city_id);
create index community_carrier_applications_to_idx on public.community_carrier_applications (to_city_id);
create index community_carrier_applications_reviewer_idx on public.community_carrier_applications (reviewed_by);

-- Row security on with no policy: nobody reads or writes the table directly; only the functions below.
alter table public.community_carrier_applications enable row level security;
revoke all on public.community_carrier_applications from public, anon, authenticated;

-- Apply (or apply again after a rejection). Same checks as the rider application (T-126).
create function public.apply_as_community_carrier(
  p_full_name text, p_phone text, p_from_city uuid, p_to_city uuid, p_days smallint[],
  p_mode text, p_cnic_last4 text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  node uuid;
  a public.community_carrier_applications;
  days smallint[];
begin
  if me is null then
    raise exception 'SIGN_IN_REQUIRED' using errcode = 'insufficient_privilege';
  end if;
  select * into a from public.community_carrier_applications where profile_id = me;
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
  if p_from_city is null or p_to_city is null or p_from_city = p_to_city
     or not exists (select 1 from public.cities where id = p_to_city) then
    raise exception 'ROUTE_REQUIRED' using errcode = 'check_violation';
  end if;
  select coalesce(array_agg(distinct d order by d), '{}') into days from unnest(p_days) d;
  if cardinality(days) = 0 or not days <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[] then
    raise exception 'DAYS_REQUIRED' using errcode = 'check_violation';
  end if;
  if p_mode is null or p_mode not in ('bus', 'van', 'car', 'train', 'motorcycle', 'air') then
    raise exception 'BAD_MODE' using errcode = 'check_violation';
  end if;
  if coalesce(p_cnic_last4, '') !~ '^[0-9]{4}$' then
    raise exception 'CNIC_REQUIRED' using errcode = 'check_violation';
  end if;
  node := private.delivery_node_for_city(p_from_city);
  if node is null then
    raise exception 'AREA_NOT_SERVED' using errcode = 'check_violation';
  end if;
  update public.profiles set full_name = btrim(p_full_name), phone = p_phone where id = me;
  insert into public.community_carrier_applications as c
    (profile_id, home_node_id, from_city_id, to_city_id, travel_days, travel_mode, cnic_last4)
  values (me, node, p_from_city, p_to_city, days, p_mode, p_cnic_last4)
  on conflict (profile_id) do update
    set home_node_id = excluded.home_node_id, from_city_id = excluded.from_city_id,
        to_city_id = excluded.to_city_id, travel_days = excluded.travel_days,
        travel_mode = excluded.travel_mode, cnic_last4 = excluded.cnic_last4,
        status = 'PENDING', reject_reason = null, reviewed_by = null, reviewed_at = null,
        updated_at = now()
    where c.status = 'REJECTED'
  returning * into a;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'community_carrier_applied', 'community_carrier_application', a.id::text,
          jsonb_build_object('from', p_from_city, 'to', p_to_city, 'mode', p_mode, 'days', days));
  return jsonb_build_object('repeat', false, 'status', a.status);
end $$;

-- The caller's own application, or null.
create function public.my_community_carrier_application()
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'status', a.status, 'reason', a.reject_reason, 'from_city', f.name, 'to_city', t.name,
    'days', to_jsonb(a.travel_days), 'mode', a.travel_mode, 'applied_at', a.created_at)
  from public.community_carrier_applications a
  join public.cities f on f.id = a.from_city_id
  join public.cities t on t.id = a.to_city_id
  where a.profile_id = (select auth.uid())
$$;

-- Review queue for admins: pending first, then the latest decisions.
create function public.community_carrier_review_queue()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  return coalesce((
    select jsonb_agg(row_to_json(q) order by (q.status = 'PENDING') desc, q.created_at desc)
    from (
      select a.id, a.status, a.reject_reason, p.full_name, p.phone, f.name as from_city,
             t.name as to_city, a.travel_days as days, a.travel_mode as mode, a.cnic_last4,
             a.created_at, a.reviewed_at
      from public.community_carrier_applications a
      join public.profiles p on p.id = a.profile_id
      join public.cities f on f.id = a.from_city_id
      join public.cities t on t.id = a.to_city_id
      order by (a.status = 'PENDING') desc, a.created_at desc
      limit 200
    ) q), '[]'::jsonb);
end $$;

-- Approve (grants the community_carrier role at the start city's hub) or reject with a reason.
create function public.review_community_carrier(p_application uuid, p_approve boolean, p_reason text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  a public.community_carrier_applications;
begin
  if not private.is_admin() then
    raise exception 'ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  select * into a from public.community_carrier_applications where id = p_application for update;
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
  update public.community_carrier_applications
     set status = case when p_approve then 'APPROVED' else 'REJECTED' end,
         reject_reason = case when p_approve then null else btrim(p_reason) end,
         reviewed_by = me, reviewed_at = now(), updated_at = now()
   where id = a.id;
  if p_approve then
    insert into public.role_assignments (profile_id, role, node_id, granted_by)
    values (a.profile_id, 'community_carrier', a.home_node_id, me)
    on conflict do nothing;
  end if;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, case when p_approve then 'community_carrier_approved' else 'community_carrier_rejected' end,
          'community_carrier_application', a.id::text,
          jsonb_build_object('profile', a.profile_id, 'reason', case when p_approve then null else btrim(p_reason) end));
  return jsonb_build_object('status', case when p_approve then 'APPROVED' else 'REJECTED' end);
end $$;

revoke all on function public.apply_as_community_carrier(text, text, uuid, uuid, smallint[], text, text),
  public.my_community_carrier_application(), public.community_carrier_review_queue(),
  public.review_community_carrier(uuid, boolean, text) from public, anon;
grant execute on function public.apply_as_community_carrier(text, text, uuid, uuid, smallint[], text, text),
  public.my_community_carrier_application(), public.community_carrier_review_queue(),
  public.review_community_carrier(uuid, boolean, text) to authenticated;
