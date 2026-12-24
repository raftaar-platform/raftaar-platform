-- T-309 (ADR 0036, founder decision 24 Dec 2026): fulfilment fees are taken from the seller's
-- COD payout, and an advance is paid at the start.
--   * Advance: one month of every bin the seller holds (Rs 200 each; Rs 3,000 a pallet) plus
--     Rs 1,000 towards receiving and packaging. Finance records the bank or wallet transfer:
--       Dr COMPANY_BANK   Cr SELLER_PREPAID(seller)
--     A bin can only be given to a seller whose advances cover the bins after this one.
--   * Monthly fees (price card, packages/domain fulfilmentStatement), posted by finance after the
--     month ends, once per seller-month (idempotent):
--       Dr SELLER_PREPAID (up to what is left)  Dr SELLER_PAYABLE (the rest)  Cr FULFILMENT_REVENUE
--     Debiting SELLER_PAYABLE lowers the next COD payout, exactly like the delivery fee does.
--   * Sales tax on these services is not added here (awaiting the tax adviser, as for carriers).

alter table public.ledger_accounts drop constraint owner_matches_type;
alter table public.ledger_accounts add constraint owner_matches_type check (
  case type
    when 'RIDER_CASH'       then rider_id is not null and node_id is null and seller_id is null
    when 'RIDER_EARNINGS'   then rider_id is not null and node_id is null and seller_id is null
    when 'NODE_CASH'        then node_id is not null and rider_id is null and seller_id is null
    when 'PARTNER_PAYABLE'  then node_id is not null and rider_id is null and seller_id is null
    when 'SECURITY_DEPOSIT' then seller_id is null and ((node_id is not null) <> (rider_id is not null))
    when 'SELLER_PAYABLE'   then seller_id is not null and rider_id is null and node_id is null
    when 'SELLER_PREPAID'   then seller_id is not null and rider_id is null and node_id is null
    else rider_id is null and node_id is null and seller_id is null
  end
);

create table public.fulfilment_advances (
  id              uuid primary key default gen_random_uuid(),
  seller_id       uuid not null references public.sellers (id),
  amount_minor    bigint not null check (amount_minor > 0),
  bank_reference  text not null unique check (bank_reference ~ '^[A-Z0-9-]{4,60}$'),
  journal_id      bigint not null references public.journals (id),
  recorded_by     uuid not null references public.profiles (id),
  recorded_at     timestamptz not null default now()
);
create table public.fulfilment_fee_postings (
  seller_id     uuid not null references public.sellers (id),
  month         date not null check (month = date_trunc('month', month)::date),
  fee_minor     bigint not null check (fee_minor >= 0),
  from_prepaid  bigint not null check (from_prepaid >= 0),
  from_cod      bigint not null check (from_cod >= 0),
  journal_id    bigint references public.journals (id),
  posted_by     uuid not null references public.profiles (id),
  posted_at     timestamptz not null default now(),
  primary key (seller_id, month),
  check (from_prepaid + from_cod = fee_minor)
);
alter table public.fulfilment_advances enable row level security;
alter table public.fulfilment_fee_postings enable row level security;
create policy fadv_read on public.fulfilment_advances for select to authenticated using (
  seller_id in (select private.my_seller_ids())
  or (select private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[])));
create policy ffee_read on public.fulfilment_fee_postings for select to authenticated using (
  seller_id in (select private.my_seller_ids())
  or (select private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[])));
grant select on public.fulfilment_advances, public.fulfilment_fee_postings to authenticated;

create function private.seller_currency(p_seller uuid) returns char(3)
language sql stable security definer set search_path = '' as $$
  select c.currency from public.sellers s join public.cities ci on ci.id = s.pickup_city_id
  join public.countries c on c.code = ci.country_code where s.id = p_seller
$$;

-- What is left of the seller's advance (paisa). SELLER_PREPAID is a liability: credits are negative.
create function private.seller_prepaid_minor(p_seller uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(-sum(e.amount_minor), 0)::bigint from public.ledger_entries e
  join public.ledger_accounts a on a.id = e.account_id
  where a.type = 'SELLER_PREPAID' and a.seller_id = p_seller
$$;

-- Advance needed to hold these bins: a month of each place plus Rs 1,000 (founder, 24 Dec 2026).
create function private.fulfilment_advance_needed(p_seller uuid, p_extra_kind text default null) returns bigint
language sql stable security definer set search_path = '' as $$
  select 100000 + coalesce(sum(case b.kind when 'PALLET' then 300000 else 20000 end), 0)
       + case p_extra_kind when 'PALLET' then 300000 when 'BIN' then 20000 else 0 end
  from public.fulfilment_bins b where b.seller_id = p_seller
$$;

-- Finance: record an advance received by bank or wallet transfer.
create function public.record_fulfilment_advance(p_seller uuid, p_amount_minor bigint, p_bank_reference text)
returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_finance(); ref text := upper(btrim(coalesce(p_bank_reference, '')));
  cur char(3); jid bigint; prev public.fulfilment_advances;
begin
  if ref !~ '^[A-Z0-9-]{4,60}$' then return 'reference'; end if;
  select * into prev from public.fulfilment_advances where bank_reference = ref;
  if found then
    return case when prev.seller_id = p_seller and prev.amount_minor = p_amount_minor then 'ok' else 'reference_used' end;
  end if;
  if p_amount_minor is null or p_amount_minor <= 0 or p_amount_minor > 100000000 then return 'amount'; end if;
  cur := private.seller_currency(p_seller);
  if cur is null then return 'not_found'; end if;
  jid := private.post_journal('fulfilment_advance', cur, jsonb_build_array(
      jsonb_build_object('account', private.ledger_account('COMPANY_BANK', cur), 'amount', p_amount_minor),
      jsonb_build_object('account', private.ledger_account('SELLER_PREPAID', cur, null, null, p_seller), 'amount', -p_amount_minor)),
    null, ref, 'Fulfilment advance', 'fulfilment_advance:' || ref);
  insert into public.fulfilment_advances (seller_id, amount_minor, bank_reference, journal_id, recorded_by)
  values (p_seller, p_amount_minor, ref, jid, me);
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'fulfilment.advance_recorded', 'seller', p_seller::text, jsonb_build_object('amount_minor', p_amount_minor, 'reference', ref));
  return 'ok';
end $$;

-- A bin goes to a seller only when the advance covers the bins after this one.
create or replace function public.assign_fulfilment_bin(p_bin uuid, p_seller uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare b public.fulfilment_bins;
begin
  select * into b from public.fulfilment_bins where id = p_bin for update;
  if not found then return 'not_found'; end if;
  perform private.require_node_staff(b.node_id);
  if exists (select 1 from public.fulfilment_stock where bin_id = b.id and qty > 0) then return 'not_empty'; end if;
  if p_seller is not null and not exists (select 1 from public.sellers where id = p_seller and status = 'active') then
    return 'seller';
  end if;
  if b.seller_id is not distinct from p_seller then return 'ok'; end if;
  if p_seller is not null
     and (select coalesce(sum(amount_minor), 0) from public.fulfilment_advances where seller_id = p_seller)
         < private.fulfilment_advance_needed(p_seller, b.kind) then
    return 'advance';
  end if;
  update public.fulfilment_bin_holds set ended_on = greatest(started_on, current_date)
  where bin_id = b.id and ended_on is null;
  if p_seller is not null then
    insert into public.fulfilment_bin_holds (bin_id, seller_id, started_on) values (b.id, p_seller, current_date);
  end if;
  update public.fulfilment_bins set seller_id = p_seller where id = b.id;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values ((select auth.uid()), 'fulfilment.bin_assigned', 'fulfilment_bin', b.id::text, jsonb_build_object('seller_id', p_seller));
  return 'ok';
end $$;

-- The approved price card, mirroring packages/domain fulfilmentStatement (paisa).
create function private.fulfilment_fee_minor(p_seller uuid, p_month date) returns bigint
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb; dim int; free_days int; first_on date; m0 date := date_trunc('month', p_month)::date; total bigint := 0; x jsonb;
begin
  r := public.fulfilment_month(p_seller, m0);
  dim := greatest(1, (r ->> 'days_in_month')::int);
  first_on := (r ->> 'first_hold_on')::date;
  free_days := case when first_on is null then 0 else least(dim, greatest(0, 30 - (m0 - first_on))) end;
  for x in select * from jsonb_array_elements(r -> 'receipts') loop
    if (x #>> '{}')::int > 0 then total := total + greatest(20000, (x #>> '{}')::int * 500); end if;
  end loop;
  for x in select * from jsonb_array_elements(r -> 'holds') loop
    total := total + round(
      (case x ->> 'kind' when 'PALLET' then 300000 else 20000 end)::numeric
      * greatest(0, least(dim, greatest(0, (x ->> 'days')::int)) - free_days) / dim);
  end loop;
  for x in select * from jsonb_array_elements(r -> 'orders') loop
    if coalesce((x ->> 'items')::int, 0) > 0 then
      total := total + 3000 + ((x ->> 'items')::int - 1) * 500
        + case x ->> 'packaging' when 'FLYER_S' then 1500 when 'FLYER_L' then 2500
            when 'BOX_S' then 6000 when 'BOX_M' then 10000 else 0 end;
    end if;
  end loop;
  return total + coalesce((r ->> 'returns')::int, 0) * 3000;
end $$;

-- Finance: post a finished month's fees, from the advance first, then from COD.
create function public.post_fulfilment_fees(p_seller uuid, p_month date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_finance(); m0 date := date_trunc('month', p_month)::date;
  cur char(3); fee bigint; pre bigint; take bigint; jid bigint; done public.fulfilment_fee_postings;
begin
  if m0 >= date_trunc('month', current_date)::date then
    return jsonb_build_object('result', 'month_not_finished');
  end if;
  select * into done from public.fulfilment_fee_postings where seller_id = p_seller and month = m0;
  if found then return jsonb_build_object('result', 'already_posted', 'fee_minor', done.fee_minor); end if;
  cur := private.seller_currency(p_seller);
  if cur is null then return jsonb_build_object('result', 'not_found'); end if;
  perform pg_advisory_xact_lock(hashtext('fulfilment_fee:' || p_seller::text));
  fee := private.fulfilment_fee_minor(p_seller, m0);
  pre := greatest(0, private.seller_prepaid_minor(p_seller));
  take := least(fee, pre);
  if fee > 0 then
    jid := private.post_journal('fulfilment_fee', cur, jsonb_build_array(
        jsonb_build_object('account', private.ledger_account('SELLER_PREPAID', cur, null, null, p_seller), 'amount', take),
        jsonb_build_object('account', private.ledger_account('SELLER_PAYABLE', cur, null, null, p_seller), 'amount', fee - take),
        jsonb_build_object('account', private.ledger_account('FULFILMENT_REVENUE', cur), 'amount', -fee)),
      null, to_char(m0, 'YYYY-MM'), 'Fulfilment fees', 'fulfilment_fee:' || p_seller || ':' || to_char(m0, 'YYYY-MM'));
  end if;
  insert into public.fulfilment_fee_postings (seller_id, month, fee_minor, from_prepaid, from_cod, journal_id, posted_by)
  values (p_seller, m0, fee, take, fee - take, jid, me);
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'fulfilment.fees_posted', 'seller', p_seller::text,
          jsonb_build_object('month', m0, 'fee_minor', fee, 'from_prepaid', take, 'from_cod', fee - take));
  return jsonb_build_object('result', 'ok', 'fee_minor', fee, 'from_prepaid', take, 'from_cod', fee - take);
end $$;

-- Seller and finance: the advance position.
create function public.fulfilment_advance_status(p_seller uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (p_seller in (select private.my_seller_ids())
          or private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[])) then
    raise exception 'NOT_ALLOWED' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object(
    'paid_minor', (select coalesce(sum(amount_minor), 0) from public.fulfilment_advances where seller_id = p_seller),
    'left_minor', private.seller_prepaid_minor(p_seller),
    'needed_for_next_bin_minor', private.fulfilment_advance_needed(p_seller, 'BIN'));
end $$;

revoke all on function private.seller_currency(uuid), private.seller_prepaid_minor(uuid),
  private.fulfilment_advance_needed(uuid, text), private.fulfilment_fee_minor(uuid, date) from public, anon;
revoke all on function public.record_fulfilment_advance(uuid, bigint, text), public.post_fulfilment_fees(uuid, date),
  public.fulfilment_advance_status(uuid) from public, anon;
grant execute on function public.record_fulfilment_advance(uuid, bigint, text), public.post_fulfilment_fees(uuid, date),
  public.fulfilment_advance_status(uuid) to authenticated;
