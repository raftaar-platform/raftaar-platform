-- T-108: seller settings after approval.
-- The owner may change the pickup address and pickup phone (operational details) at any time;
-- every change is audited and flagged for the team. Business name, city and identity stay
-- locked after review (changing them needs a new review). Payout account changes keep using
-- set_seller_payout_account, which pauses payouts until an admin re-approves (FL-02).

create function public.update_pickup_details(p_address text, p_phone text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.sellers := private.owned_seller();
  addr text := btrim(coalesce(p_address, ''));
  flags text[] := '{}';
begin
  if s.id is null then
    raise exception 'NO_SELLER' using errcode = 'no_data_found';
  end if;
  if s.kyc_status <> 'approved' then
    raise exception 'NOT_APPROVED' using errcode = 'check_violation';
  end if;
  if char_length(addr) < 5 or char_length(addr) > 500 then
    raise exception 'BAD_ADDRESS' using errcode = 'check_violation';
  end if;
  if p_phone is null or p_phone !~ '^\+923[0-9]{9}$' then
    raise exception 'BAD_PHONE' using errcode = 'check_violation';
  end if;
  if addr = s.pickup_address and p_phone = s.phone then
    return;
  end if;
  if p_phone is distinct from s.phone then
    flags := array['phone_changed'];
  end if;
  update public.sellers
  set pickup_address = addr, phone = p_phone,
      kyc_flags = (select array(select distinct unnest(kyc_flags || flags)))
  where id = s.id;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, old_value, new_value)
  values ((select auth.uid()), 'seller.pickup_details', 'seller', s.id::text,
          jsonb_build_object('address', s.pickup_address, 'phone', s.phone),
          jsonb_build_object('address', addr, 'phone', p_phone));
end $$;

-- Everything the settings page shows, for the signed-in owner. Account numbers never leave the vault.
create function public.my_seller_settings() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when s.id is null then null else jsonb_build_object(
    'seller', s.id,
    'ref', s.application_ref,
    'business_name', s.business_name,
    'city', c.name,
    'pickup_address', s.pickup_address,
    'phone', s.phone,
    'kyc_status', s.kyc_status,
    'risk_tier', s.risk_tier,
    'cod_limit_minor', t.cod_limit_minor,
    'payout_paused', coalesce(s.payout_hold_until > now(), false),
    'payout', (
      select jsonb_build_object('method', a.method, 'title', a.account_title, 'bank', a.bank_name,
                                'last4', a.account_last4, 'verified', a.verified_at is not null)
      from public.seller_payout_accounts a where a.seller_id = s.id and a.is_default
    )
  ) end
  from (select (private.owned_seller()).*) s
  left join public.cities c on c.id = s.pickup_city_id
  left join public.seller_risk_tiers t on t.tier = s.risk_tier;
$$;

revoke all on function public.update_pickup_details(text, text) from public, anon;
revoke all on function public.my_seller_settings() from public, anon;
grant execute on function public.update_pickup_details(text, text) to authenticated;
grant execute on function public.my_seller_settings() to authenticated;
