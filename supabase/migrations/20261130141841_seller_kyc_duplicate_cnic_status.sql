-- T-052 fix: raising an error undid the duplicate-CNIC flag and audit entry. The function now
-- records both and returns 'duplicate' (the CNIC is not saved, so the KYC cannot be submitted).
drop function public.submit_seller_cnic(text);

create function public.submit_seller_cnic(p_cnic text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  s public.sellers := private.owned_seller();
  digits text := regexp_replace(coalesce(p_cnic, ''), '[^0-9]', '', 'g');
  h text;
begin
  perform private.require_editable(s);
  if length(digits) <> 13 then raise exception 'BAD_CNIC' using errcode = 'check_violation'; end if;
  h := private.identity_hash('cnic', digits);
  if exists (select 1 from public.identity_documents where kind = 'cnic' and number_hash = h and profile_id <> me) then
    update public.sellers set kyc_flags = (select array(select distinct unnest(kyc_flags || array['duplicate_cnic'])))
    where id = s.id;
    insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
    values (me, 'kyc_duplicate_cnic', 'seller', s.id::text, jsonb_build_object('last4', right(digits, 4)));
    return 'duplicate';
  end if;
  if exists (select 1 from public.identity_documents d join public.role_assignments ra on ra.profile_id = d.profile_id
             join public.sellers x on x.id = ra.seller_id
             where d.kind = 'cnic' and d.number_hash = h and x.kyc_status = 'rejected') then
    update public.sellers set kyc_flags = (select array(select distinct unnest(kyc_flags || array['matches_rejected_cnic'])))
    where id = s.id;
  end if;
  delete from public.identity_documents where profile_id = me and kind = 'cnic' and verified_at is null;
  insert into public.identity_documents (profile_id, kind, number_last4, number_hash)
  values (me, 'cnic', right(digits, 4), h)
  on conflict (kind, number_hash) do nothing;
  return 'ok';
end $$;

revoke all on function public.submit_seller_cnic(text) from public, anon;
grant execute on function public.submit_seller_cnic(text) to authenticated;
