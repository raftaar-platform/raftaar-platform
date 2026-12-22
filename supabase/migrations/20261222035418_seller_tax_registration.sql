-- T-177 (founder, 22 Dec 2026): FBR does not allow couriers to serve sellers who are not
-- registered, so the seller application now needs the NTN (income tax) and the STRN (sales tax
-- registration number) before it can be sent for review. Changing the NTN resets the Active
-- Taxpayers List check, so finance checks it again.
alter table public.sellers
  add column strn text check (strn is null or strn ~ '^[0-9]{7,13}(-?[0-9])?$');

create function public.set_my_tax_ids(p_ntn text, p_strn text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.sellers := private.owned_seller();
  v_ntn text := nullif(regexp_replace(coalesce(p_ntn, ''), '\s', '', 'g'), '');
  v_strn text := nullif(regexp_replace(coalesce(p_strn, ''), '\s', '', 'g'), '');
begin
  perform private.require_editable(s);
  if v_ntn is null or v_ntn !~ '^[0-9]{7}(-?[0-9])?$|^[0-9]{13}$' then
    raise exception 'BAD_NTN' using errcode = 'check_violation';
  end if;
  if v_strn is null or v_strn !~ '^[0-9]{7,13}(-?[0-9])?$' then
    raise exception 'BAD_STRN' using errcode = 'check_violation';
  end if;
  update public.sellers
  set ntn = v_ntn, strn = v_strn,
      atl_status = case when ntn is distinct from v_ntn then 'UNKNOWN' else atl_status end,
      atl_checked_at = case when ntn is distinct from v_ntn then null else atl_checked_at end
  where id = s.id;
end $$;
revoke all on function public.set_my_tax_ids(text, text) from public, anon;
grant execute on function public.set_my_tax_ids(text, text) to authenticated;

create or replace function public.submit_seller_kyc() returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.sellers := private.owned_seller();
  missing text[] := '{}';
begin
  perform private.require_editable(s);
  if s.phone is null or s.pickup_address is null or s.pickup_city_id is null then
    missing := array_append(missing, 'profile');
  end if;
  if not exists (select 1 from public.identity_documents where profile_id = (select auth.uid()) and kind = 'cnic') then
    missing := array_append(missing, 'cnic');
  end if;
  if not exists (select 1 from public.seller_documents where seller_id = s.id and kind = 'cnic_front') then
    missing := array_append(missing, 'cnic_front');
  end if;
  if not exists (select 1 from public.seller_documents where seller_id = s.id and kind = 'cnic_back') then
    missing := array_append(missing, 'cnic_back');
  end if;
  if not exists (select 1 from public.seller_payout_accounts where seller_id = s.id and is_default) then
    missing := array_append(missing, 'payout');
  end if;
  if s.ntn is null or s.strn is null then
    missing := array_append(missing, 'tax');
  end if;
  if array_length(missing, 1) > 0 then
    raise exception 'KYC_INCOMPLETE: %', array_to_string(missing, ',') using errcode = 'check_violation';
  end if;
  update public.sellers set kyc_status = 'submitted', kyc_submitted_at = now() where id = s.id;
end $$;


-- Reviewers see the tax registration on the KYC queue.
drop function public.seller_kyc_queue();
create function public.seller_kyc_queue()
returns table (seller_id uuid, application_ref text, business_name text, city text, phone text,
  owner_name text, owner_email text, kyc_status public.kyc_status, submitted_at timestamptz,
  hours_waiting numeric, overdue boolean, flags text[], cnic_last4 text,
  payout_method public.payout_method, payout_last4 text, ntn text, strn text, atl_status text)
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
    a.method, a.account_last4, s.ntn, s.strn, s.atl_status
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

