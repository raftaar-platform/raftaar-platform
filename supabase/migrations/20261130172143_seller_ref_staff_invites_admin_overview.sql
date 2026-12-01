-- T-100: application reference for sellers, staff invitations, admin overview, CNIC photos only.

-- 1. A short reference every seller gets when they apply, to quote when they contact us.
alter table public.sellers add column seller_no bigint generated always as identity;
alter table public.sellers
  add column application_ref text generated always as ('RXS-' || lpad(seller_no::text, 6, '0')) stored;
create unique index sellers_application_ref_key on public.sellers (application_ref);

-- 2. CNIC documents must be photos (JPG or PNG); a PDF cannot be checked as a card photo.
update storage.buckets set allowed_mime_types = array['image/jpeg', 'image/png'] where id = 'seller-kyc';

-- 3. Staff invitations: a role waits for an email and is granted when that person signs up
--    (or at once if they already have an account). Only super admins invite.
create table public.staff_invites (
  id           uuid primary key default gen_random_uuid(),
  email        text not null check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role         public.app_role not null check (role in ('super_admin', 'admin', 'finance')),
  invited_by   uuid references public.profiles (id),
  created_at   timestamptz not null default now(),
  accepted_at  timestamptz,
  accepted_by  uuid references public.profiles (id),
  cancelled_at timestamptz
);
create unique index staff_invites_open_key on public.staff_invites (email, role)
  where accepted_at is null and cancelled_at is null;
alter table public.staff_invites enable row level security;
grant select on public.staff_invites to authenticated;
create policy staff_invites_admin_read on public.staff_invites for select to authenticated
  using ((select private.is_admin()));

create function private.apply_staff_invites(p_profile uuid, p_email text) returns int
language plpgsql security definer set search_path = '' as $$
declare
  inv record;
  n int := 0;
begin
  for inv in
    select * from public.staff_invites
    where email = lower(p_email) and accepted_at is null and cancelled_at is null
    for update
  loop
    if not exists (select 1 from public.role_assignments
                   where profile_id = p_profile and role = inv.role and revoked_at is null) then
      insert into public.role_assignments (profile_id, role, granted_by)
      values (p_profile, inv.role, inv.invited_by);
    end if;
    update public.staff_invites set accepted_at = now(), accepted_by = p_profile where id = inv.id;
    insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
    values (inv.invited_by, 'staff_invite_accepted', 'profile', p_profile::text,
            jsonb_build_object('role', inv.role));
    n := n + 1;
  end loop;
  return n;
end $$;

create function private.on_profile_apply_invites() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.email is not null then perform private.apply_staff_invites(new.id, new.email); end if;
  return new;
end $$;
create trigger profiles_apply_staff_invites after insert on public.profiles
  for each row execute function private.on_profile_apply_invites();

revoke all on function private.apply_staff_invites(uuid, text), private.on_profile_apply_invites()
  from public, anon, authenticated;

create function public.invite_staff(p_email text, p_role public.app_role) returns text
language plpgsql security definer set search_path = '' as $$
declare
  em text := lower(trim(p_email));
  target uuid;
begin
  if not private.has_any_role(array['super_admin']::public.app_role[]) then
    raise exception 'SUPER_ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  if p_role not in ('super_admin', 'admin', 'finance') then
    raise exception 'ROLE_NOT_INVITABLE' using errcode = 'check_violation';
  end if;
  insert into public.staff_invites (email, role, invited_by)
  values (em, p_role, (select auth.uid()))
  on conflict (email, role) where accepted_at is null and cancelled_at is null do nothing;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values ((select auth.uid()), 'staff_invited', 'staff_invite', em, jsonb_build_object('role', p_role));
  select id into target from public.profiles where email = em;
  if target is not null then
    perform private.apply_staff_invites(target, em);
    return 'granted';
  end if;
  return 'invited';
end $$;
revoke all on function public.invite_staff(text, public.app_role) from public, anon;
grant execute on function public.invite_staff(text, public.app_role) to authenticated;

-- 4. Numbers for the admin home page.
create function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (select private.is_admin()) then
    raise exception 'ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object(
    'kyc_waiting', (select count(*) from public.sellers where kyc_status = 'submitted'),
    'kyc_overdue', (select count(*) from public.sellers
                    where kyc_status = 'submitted' and kyc_submitted_at < now() - interval '24 hours'),
    'payout_changes', (select count(*) from public.sellers where 'payout_changed' = any (kyc_flags)),
    'sellers_approved', (select count(*) from public.sellers where kyc_status = 'approved'),
    'sellers_total', (select count(*) from public.sellers),
    'invites_open', (select count(*) from public.staff_invites
                     where accepted_at is null and cancelled_at is null)
  );
end $$;
revoke all on function public.admin_overview() from public, anon;
grant execute on function public.admin_overview() to authenticated;

-- 5. The review queue shows the application reference.
drop function public.seller_kyc_queue();
create function public.seller_kyc_queue()
returns table (seller_id uuid, application_ref text, business_name text, city text, phone text,
  owner_name text, owner_email text, kyc_status public.kyc_status, submitted_at timestamptz,
  hours_waiting numeric, overdue boolean, flags text[], cnic_last4 text,
  payout_method public.payout_method, payout_last4 text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (select private.is_admin()) then
    raise exception 'ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  return query
  select s.id, s.application_ref, s.business_name, c.name, s.phone, p.full_name, p.email, s.kyc_status,
    s.kyc_submitted_at,
    round(extract(epoch from now() - s.kyc_submitted_at) / 3600, 1),
    s.kyc_submitted_at < now() - interval '24 hours',
    s.kyc_flags,
    (select d.number_last4 from public.identity_documents d where d.profile_id = p.id and d.kind = 'cnic' limit 1),
    a.method, a.account_last4
  from public.sellers s
  left join public.cities c on c.id = s.pickup_city_id
  left join public.role_assignments ra on ra.seller_id = s.id and ra.role = 'seller_owner' and ra.revoked_at is null
  left join public.profiles p on p.id = ra.profile_id
  left join public.seller_payout_accounts a on a.seller_id = s.id and a.is_default
  where s.kyc_status = 'submitted' or 'payout_changed' = any (s.kyc_flags)
  order by s.kyc_submitted_at nulls last;
end $$;
revoke all on function public.seller_kyc_queue() from public, anon;
grant execute on function public.seller_kyc_queue() to authenticated;
