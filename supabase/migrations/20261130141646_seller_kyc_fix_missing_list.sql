-- T-052 fix: append typed text to the "missing" list (an untyped literal was read as an array).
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
  if array_length(missing, 1) > 0 then
    raise exception 'KYC_INCOMPLETE: %', array_to_string(missing, ',') using errcode = 'check_violation';
  end if;
  update public.sellers set kyc_status = 'submitted', kyc_submitted_at = now() where id = s.id;
end $$;
