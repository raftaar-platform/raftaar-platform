-- T-201: the pilot seller list and its onboarding funnel. Admins add each pilot seller by the
-- email they will sign up with; the funnel follows that email through sign-up, KYC, approval
-- and booking. Nothing here changes parcels, money or proof of delivery.
create table public.pilot_sellers (
  id             uuid primary key default gen_random_uuid(),
  email          text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  business_name  text not null check (char_length(business_name) between 2 and 120),
  contact_phone  text check (contact_phone is null or contact_phone ~ '^03[0-9]{9}$'),
  city_id        uuid references public.cities (id),
  notes          text check (notes is null or char_length(notes) <= 500),
  invited_by     uuid not null references public.profiles (id),
  invited_at     timestamptz not null default now(),
  removed_at     timestamptz
);
create unique index pilot_sellers_email_key on public.pilot_sellers (lower(email)) where removed_at is null;
alter table public.pilot_sellers enable row level security;
create policy pilot_sellers_admin_read on public.pilot_sellers for select to authenticated
  using ((select private.has_any_role(array['super_admin', 'admin']::public.app_role[])));
grant select on public.pilot_sellers to authenticated;

create function public.add_pilot_seller(p_email text, p_business text, p_phone text default null,
  p_city uuid default null, p_notes text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare v_email text := lower(trim(coalesce(p_email, ''))); v_phone text := nullif(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g'), '');
begin
  if not private.has_any_role(array['super_admin', 'admin']::public.app_role[]) then
    raise exception 'ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return 'email'; end if;
  if char_length(trim(coalesce(p_business, ''))) not between 2 and 120 then return 'business'; end if;
  if v_phone is not null and v_phone !~ '^03[0-9]{9}$' then return 'phone'; end if;
  if exists (select 1 from public.pilot_sellers where lower(email) = v_email and removed_at is null) then return 'exists'; end if;
  insert into public.pilot_sellers (email, business_name, contact_phone, city_id, notes, invited_by)
  values (v_email, trim(p_business), v_phone, p_city, nullif(trim(coalesce(p_notes, '')), ''), (select auth.uid()));
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values ((select auth.uid()), 'pilot.seller_added', 'pilot_seller', v_email, jsonb_build_object('business', trim(p_business)));
  return 'ok';
end $$;

create function public.remove_pilot_seller(p_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_any_role(array['super_admin', 'admin']::public.app_role[]) then
    raise exception 'ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  update public.pilot_sellers set removed_at = now() where id = p_id and removed_at is null;
  if not found then return 'not_found'; end if;
  insert into public.audit_log (actor_id, action, entity_type, entity_id)
  values ((select auth.uid()), 'pilot.seller_removed', 'pilot_seller', p_id::text);
  return 'ok';
end $$;

-- Stage of each pilot seller: invited -> signed_up -> profile -> kyc_submitted -> approved
-- -> booked (any parcel) -> live (a parcel booked in the last 7 days).
create function public.pilot_funnel() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_any_role(array['super_admin', 'admin']::public.app_role[]) then
    raise exception 'ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', q.id, 'email', q.email, 'business_name', q.business_name, 'contact_phone', q.contact_phone,
      'city', q.city, 'notes', q.notes, 'invited_at', q.invited_at, 'seller_no', q.seller_no,
      'parcels', q.parcels, 'last_booked_at', q.last_booked,
      'stage', case
        when q.last_booked >= now() - interval '7 days' then 'live'
        when q.parcels > 0 then 'booked'
        when q.status = 'active' then 'approved'
        when q.kyc_status = 'submitted' then 'kyc_submitted'
        when q.kyc_status = 'changes_requested' then 'changes_requested'
        when q.seller_id is not null then 'profile'
        when q.profile_id is not null then 'signed_up'
        else 'invited' end) order by q.invited_at), '[]'::jsonb)
    from (
      select ps.id, ps.email, ps.business_name, ps.contact_phone, c.name as city, ps.notes, ps.invited_at,
             pr.id as profile_id, s.id as seller_id, s.seller_no, s.status, s.kyc_status::text as kyc_status,
             (select count(*) from public.parcels p where p.seller_id = s.id) as parcels,
             (select max(p.created_at) from public.parcels p where p.seller_id = s.id) as last_booked
      from public.pilot_sellers ps
      left join public.cities c on c.id = ps.city_id
      left join public.profiles pr on lower(pr.email) = lower(ps.email)
      left join lateral (
        select s.* from public.role_assignments ra join public.sellers s on s.id = ra.seller_id
        where ra.profile_id = pr.id and ra.role = 'seller_owner' and ra.revoked_at is null
        order by s.created_at limit 1) s on true
      where ps.removed_at is null) q);
end $$;

revoke all on function public.add_pilot_seller(text, text, text, uuid, text), public.remove_pilot_seller(uuid), public.pilot_funnel() from public, anon;
grant execute on function public.add_pilot_seller(text, text, text, uuid, text), public.remove_pilot_seller(uuid), public.pilot_funnel() to authenticated;
