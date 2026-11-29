-- T-022: money core — a double-entry ledger in integer minor units.
--
-- Every movement of money is a journal whose entries sum to zero (debits positive,
-- credits negative). Balances are never stored; they are the sum of entries, so they
-- cannot drift. Journals and entries are append-only: mistakes are corrected with a
-- reversing journal, never by editing (IAS 8 / audit-trail requirement).
--
-- Account types:
--   RIDER_CASH         cash a rider is holding (COD collected, not yet deposited)
--   NODE_CASH          cash held at a hub or outlet
--   COMPANY_BANK       the company bank account
--   SELLER_PAYABLE     what Raftaar owes a seller (negative = seller owes Raftaar)
--   DELIVERY_REVENUE   delivery fees earned
--   RIDER_EARNINGS     what Raftaar owes a gig rider for completed jobs

create type public.ledger_account_type as enum (
  'RIDER_CASH', 'NODE_CASH', 'COMPANY_BANK', 'SELLER_PAYABLE', 'DELIVERY_REVENUE', 'RIDER_EARNINGS'
);

create table public.money_settings (
  country_code          char(2) primary key references public.countries (code),
  rider_cash_warn_minor bigint not null check (rider_cash_warn_minor > 0),
  rider_cash_lock_minor bigint not null check (rider_cash_lock_minor > 0),
  payout_target_hours   int not null default 24,
  payout_max_hours      int not null default 48,
  check (rider_cash_lock_minor > rider_cash_warn_minor)
);
-- BR-02: warn at PKR 25,000, lock at PKR 30,000 (same as packages/domain/src/rider-wallet.ts)
insert into public.money_settings (country_code, rider_cash_warn_minor, rider_cash_lock_minor)
values ('PK', 2500000, 3000000);

create table public.ledger_accounts (
  id              uuid primary key default gen_random_uuid(),
  type            public.ledger_account_type not null,
  currency        char(3) not null check (currency ~ '^[A-Z]{3}$'),
  rider_id        uuid references public.riders (profile_id) on delete restrict,
  node_id         uuid references public.nodes (id) on delete restrict,
  seller_id       uuid references public.sellers (id) on delete restrict,
  created_at      timestamptz not null default now(),
  constraint owner_matches_type check (
    case type
      when 'RIDER_CASH'     then rider_id is not null and node_id is null and seller_id is null
      when 'RIDER_EARNINGS' then rider_id is not null and node_id is null and seller_id is null
      when 'NODE_CASH'      then node_id is not null and rider_id is null and seller_id is null
      when 'SELLER_PAYABLE' then seller_id is not null and rider_id is null and node_id is null
      else rider_id is null and node_id is null and seller_id is null
    end
  )
);
create unique index ledger_accounts_owner_key on public.ledger_accounts
  (type, currency, coalesce(rider_id, node_id, seller_id, '00000000-0000-0000-0000-000000000000'::uuid));

create table public.journals (
  id               bigint generated always as identity primary key,
  kind             text not null check (kind ~ '^[a-z_]{3,40}$'),
  currency         char(3) not null,
  parcel_id        uuid references public.parcels (id) on delete restrict,
  reference        text,
  memo             text,
  idempotency_key  text unique,
  reverses_id      bigint references public.journals (id),
  created_by       uuid references public.profiles (id),
  created_at       timestamptz not null default now()
);
create index journals_parcel_idx on public.journals (parcel_id) where parcel_id is not null;

create table public.ledger_entries (
  id           bigint generated always as identity primary key,
  journal_id   bigint not null references public.journals (id) on delete restrict,
  account_id   uuid not null references public.ledger_accounts (id) on delete restrict,
  amount_minor bigint not null check (amount_minor <> 0),
  created_at   timestamptz not null default now()
);
create index ledger_entries_account_idx on public.ledger_entries (account_id, created_at);
create index ledger_entries_journal_idx on public.ledger_entries (journal_id);

create trigger journals_append_only before update or delete on public.journals
  for each row execute function private.forbid_update_delete();
create trigger ledger_entries_append_only before update or delete on public.ledger_entries
  for each row execute function private.forbid_update_delete();

-- Every journal must balance to zero and use one currency, checked at commit.
create function private.check_journal_balanced() returns trigger
language plpgsql set search_path = '' as $$
declare
  total bigint;
  bad_currency int;
begin
  select coalesce(sum(e.amount_minor), 0) into total
  from public.ledger_entries e where e.journal_id = new.journal_id;
  if total <> 0 then
    raise exception 'Journal % does not balance (off by %)', new.journal_id, total
      using errcode = 'check_violation';
  end if;
  select count(*) into bad_currency
  from public.ledger_entries e
  join public.ledger_accounts a on a.id = e.account_id
  join public.journals j on j.id = e.journal_id
  where e.journal_id = new.journal_id and a.currency <> j.currency;
  if bad_currency > 0 then
    raise exception 'Journal % mixes currencies', new.journal_id using errcode = 'check_violation';
  end if;
  return null;
end $$;

create constraint trigger ledger_entries_balanced
  after insert on public.ledger_entries
  deferrable initially deferred
  for each row execute function private.check_journal_balanced();

-- ---------------------------------------------------------------------------
-- Posting helpers (private; called only by the business functions below)
-- ---------------------------------------------------------------------------
create function private.ledger_account(
  p_type public.ledger_account_type, p_currency char(3),
  p_rider uuid default null, p_node uuid default null, p_seller uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  acc uuid;
begin
  select id into acc from public.ledger_accounts
  where type = p_type and currency = p_currency
    and rider_id is not distinct from p_rider
    and node_id is not distinct from p_node
    and seller_id is not distinct from p_seller;
  if acc is null then
    insert into public.ledger_accounts (type, currency, rider_id, node_id, seller_id)
    values (p_type, p_currency, p_rider, p_node, p_seller)
    on conflict do nothing
    returning id into acc;
    if acc is null then  -- created concurrently
      select id into acc from public.ledger_accounts
      where type = p_type and currency = p_currency
        and rider_id is not distinct from p_rider and node_id is not distinct from p_node
        and seller_id is not distinct from p_seller;
    end if;
  end if;
  return acc;
end $$;

-- entries: jsonb array of {"account": uuid, "amount": bigint}
create function private.post_journal(
  p_kind text, p_currency char(3), p_entries jsonb,
  p_parcel uuid default null, p_reference text default null,
  p_memo text default null, p_idempotency_key text default null
) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  jid bigint;
begin
  if p_idempotency_key is not null then
    select id into jid from public.journals where idempotency_key = p_idempotency_key;
    if jid is not null then return jid; end if;   -- already posted: no double posting
  end if;
  insert into public.journals (kind, currency, parcel_id, reference, memo, idempotency_key, created_by)
  values (p_kind, p_currency, p_parcel, p_reference, p_memo, p_idempotency_key, (select auth.uid()))
  returning id into jid;
  -- one statement, so the balance check sees the whole journal even in IMMEDIATE mode
  insert into public.ledger_entries (journal_id, account_id, amount_minor)
  select jid, (e ->> 'account')::uuid, (e ->> 'amount')::bigint
  from jsonb_array_elements(p_entries) e
  where (e ->> 'amount')::bigint <> 0;
  return jid;
end $$;

create function private.account_balance(p_account uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(amount_minor), 0) from public.ledger_entries where account_id = p_account;
$$;

-- Rider cash in hand and its BR-02 status.
create function private.rider_cash_minor(p_rider uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(e.amount_minor), 0)
  from public.ledger_entries e
  join public.ledger_accounts a on a.id = e.account_id
  where a.type = 'RIDER_CASH' and a.rider_id = p_rider;
$$;

create function private.rider_cash_status(p_rider uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when private.rider_cash_minor(p_rider) >= s.rider_cash_lock_minor then 'LOCKED'
    when private.rider_cash_minor(p_rider) >= s.rider_cash_warn_minor then 'WARN'
    else 'OK' end
  from public.riders r
  join public.nodes n on n.id = r.home_node_id
  join public.cities c on c.id = n.city_id
  join public.money_settings s on s.country_code = c.country_code
  where r.profile_id = p_rider;
$$;

-- ---------------------------------------------------------------------------
-- Automatic posting when a parcel is delivered
--   COD:     Dr RIDER_CASH cod        Cr SELLER_PAYABLE cod
--   Fee:     Dr SELLER_PAYABLE fee    Cr DELIVERY_REVENUE fee
-- (A prepaid parcel has only the fee line: the seller owes the fee.)
-- ---------------------------------------------------------------------------
create function private.parcels_post_delivery() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  rider_cash uuid;
  payable uuid;
  revenue uuid;
  entries jsonb := '[]'::jsonb;
begin
  payable := private.ledger_account('SELLER_PAYABLE', new.currency, p_seller => new.seller_id);
  revenue := private.ledger_account('DELIVERY_REVENUE', new.currency);

  if new.cod_amount_minor > 0 then
    if new.assigned_rider_id is null then
      raise exception 'COD parcel % delivered without an assigned rider', new.awb
        using errcode = 'check_violation';
    end if;
    rider_cash := private.ledger_account('RIDER_CASH', new.currency, p_rider => new.assigned_rider_id);
    entries := entries
      || jsonb_build_object('account', rider_cash, 'amount', new.cod_amount_minor)
      || jsonb_build_object('account', payable, 'amount', -new.cod_amount_minor);
  end if;

  entries := entries
    || jsonb_build_object('account', payable, 'amount', new.delivery_fee_minor)
    || jsonb_build_object('account', revenue, 'amount', -new.delivery_fee_minor);

  perform private.post_journal('parcel_delivered', new.currency, entries, new.id, new.awb,
    null, 'delivered:' || new.id::text);
  return null;
end $$;

create trigger parcels_post_delivery after update of state on public.parcels
  for each row when (new.state = 'DELIVERED' and old.state is distinct from new.state)
  execute function private.parcels_post_delivery();

-- ---------------------------------------------------------------------------
-- Rider hands cash to the hub: Dr NODE_CASH  Cr RIDER_CASH
-- ---------------------------------------------------------------------------
create table public.cash_deposits (
  id            uuid primary key default gen_random_uuid(),
  rider_id      uuid not null references public.riders (profile_id),
  node_id       uuid not null references public.nodes (id),
  amount_minor  bigint not null check (amount_minor > 0),
  currency      char(3) not null,
  received_by   uuid not null references public.profiles (id),
  journal_id    bigint not null references public.journals (id),
  created_at    timestamptz not null default now()
);
create index cash_deposits_rider_idx on public.cash_deposits (rider_id, created_at desc);
create trigger cash_deposits_append_only before update or delete on public.cash_deposits
  for each row execute function private.forbid_update_delete();

create function public.record_cash_deposit(p_rider uuid, p_node uuid, p_amount_minor bigint)
returns public.cash_deposits
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  cur char(3);
  held bigint;
  jid bigint;
  d public.cash_deposits%rowtype;
begin
  if not exists (
    select 1 from public.role_assignments ra
    where ra.profile_id = me and ra.revoked_at is null and ra.node_id = p_node
      and ra.role in ('hub_manager', 'hub_staff', 'counter_agent')
  ) then
    raise exception 'NOT_STAFF_AT_THIS_NODE' using errcode = 'insufficient_privilege';
  end if;
  select c.currency into cur from public.nodes n
    join public.cities ci on ci.id = n.city_id
    join public.countries c on c.code = ci.country_code
  where n.id = p_node;
  held := private.rider_cash_minor(p_rider);
  if p_amount_minor > held then
    raise exception 'DEPOSIT_EXCEEDS_CASH_HELD: rider holds % minor units', held
      using errcode = 'check_violation';
  end if;
  jid := private.post_journal('cash_deposit', cur, jsonb_build_array(
    jsonb_build_object('account', private.ledger_account('NODE_CASH', cur, p_node => p_node), 'amount', p_amount_minor),
    jsonb_build_object('account', private.ledger_account('RIDER_CASH', cur, p_rider => p_rider), 'amount', -p_amount_minor)
  ));
  insert into public.cash_deposits (rider_id, node_id, amount_minor, currency, received_by, journal_id)
  values (p_rider, p_node, p_amount_minor, cur, me, jid)
  returning * into d;
  return d;
end $$;

-- ---------------------------------------------------------------------------
-- Walk-in counter payment for a booking: Dr NODE_CASH  Cr DELIVERY_REVENUE
-- ---------------------------------------------------------------------------
create table public.counter_transactions (
  id            uuid primary key default gen_random_uuid(),
  node_id       uuid not null references public.nodes (id),
  parcel_id     uuid references public.parcels (id),
  amount_minor  bigint not null check (amount_minor > 0),
  currency      char(3) not null,
  method        text not null check (method in ('cash', 'card', 'wallet')),
  taken_by      uuid not null references public.profiles (id),
  journal_id    bigint not null references public.journals (id),
  created_at    timestamptz not null default now()
);
create trigger counter_transactions_append_only before update or delete on public.counter_transactions
  for each row execute function private.forbid_update_delete();

-- ---------------------------------------------------------------------------
-- Seller payouts (Release 1: manual bank transfer from the company account,
-- with slip, transaction ID, date/time and source account shown to the seller)
-- Paid: Dr SELLER_PAYABLE  Cr COMPANY_BANK
-- ---------------------------------------------------------------------------
create type public.payout_status as enum ('DRAFT', 'APPROVED', 'PAID', 'CANCELLED');

create table public.payouts (
  id                     uuid primary key default gen_random_uuid(),
  seller_id              uuid not null references public.sellers (id),
  payout_account_id      uuid references public.seller_payout_accounts (id),
  currency               char(3) not null,
  amount_minor           bigint not null check (amount_minor > 0),
  status                 public.payout_status not null default 'DRAFT',
  due_by                 timestamptz not null,
  approved_by            uuid references public.profiles (id),
  approved_at            timestamptz,
  paid_by                uuid references public.profiles (id),
  paid_at                timestamptz,
  bank_transaction_id    text,
  slip_path              text,
  source_account_last4   text check (source_account_last4 ~ '^[0-9A-Z]{4}$'),
  journal_id             bigint references public.journals (id),
  created_at             timestamptz not null default now(),
  constraint paid_has_proof check (
    status <> 'PAID' or (paid_at is not null and bank_transaction_id is not null
                         and slip_path is not null and source_account_last4 is not null
                         and journal_id is not null)
  )
);
create index payouts_seller_idx on public.payouts (seller_id, created_at desc);

create table public.payout_items (
  payout_id     uuid not null references public.payouts (id) on delete restrict,
  parcel_id     uuid not null references public.parcels (id) on delete restrict,
  amount_minor  bigint not null,
  primary key (payout_id, parcel_id)
);
-- A parcel can be paid out only once.
create unique index payout_items_parcel_key on public.payout_items (parcel_id);

create function public.mark_payout_paid(
  p_payout_id uuid, p_bank_transaction_id text, p_slip_path text, p_source_account_last4 text
) returns public.payouts
language plpgsql security definer set search_path = '' as $$
declare
  p public.payouts%rowtype;
  jid bigint;
begin
  if not private.has_any_role(array['finance', 'super_admin']::public.app_role[]) then
    raise exception 'FINANCE_ONLY' using errcode = 'insufficient_privilege';
  end if;
  select * into p from public.payouts where id = p_payout_id for update;
  if not found or p.status <> 'APPROVED' then
    raise exception 'PAYOUT_NOT_APPROVED' using errcode = 'check_violation';
  end if;
  if p.approved_by = (select auth.uid()) then
    raise exception 'MAKER_CHECKER: approver cannot also mark paid' using errcode = 'insufficient_privilege';
  end if;
  jid := private.post_journal('seller_payout', p.currency, jsonb_build_array(
    jsonb_build_object('account', private.ledger_account('SELLER_PAYABLE', p.currency, p_seller => p.seller_id), 'amount', p.amount_minor),
    jsonb_build_object('account', private.ledger_account('COMPANY_BANK', p.currency), 'amount', -p.amount_minor)
  ), null, p_bank_transaction_id, null, 'payout:' || p.id::text);
  update public.payouts
  set status = 'PAID', paid_by = (select auth.uid()), paid_at = now(),
      bank_transaction_id = p_bank_transaction_id, slip_path = p_slip_path,
      source_account_last4 = p_source_account_last4, journal_id = jid
  where id = p.id
  returning * into p;
  return p;
end $$;

create function public.approve_payout(p_payout_id uuid) returns public.payouts
language plpgsql security definer set search_path = '' as $$
declare
  p public.payouts%rowtype;
begin
  if not private.has_any_role(array['finance', 'super_admin']::public.app_role[]) then
    raise exception 'FINANCE_ONLY' using errcode = 'insufficient_privilege';
  end if;
  update public.payouts set status = 'APPROVED', approved_by = (select auth.uid()), approved_at = now()
  where id = p_payout_id and status = 'DRAFT'
  returning * into p;
  if not found then
    raise exception 'PAYOUT_NOT_DRAFT' using errcode = 'check_violation';
  end if;
  return p;
end $$;

revoke all on function public.record_cash_deposit(uuid, uuid, bigint), public.mark_payout_paid(uuid, text, text, text),
  public.approve_payout(uuid) from public, anon;
grant execute on function public.record_cash_deposit(uuid, uuid, bigint), public.mark_payout_paid(uuid, text, text, text),
  public.approve_payout(uuid) to authenticated;
revoke all on function private.post_journal(text, char, jsonb, uuid, text, text, text),
  private.ledger_account(public.ledger_account_type, char, uuid, uuid, uuid) from public, anon, authenticated;

-- COD jobs must not go to a rider whose cash is locked (BR-02).
create or replace function private.eligible_riders(p_request_id uuid, p_radius_m int)
returns table (rider_id uuid, distance_m int)
language sql stable security definer set search_path = '' as $$
  with req as (
    select r.*, s.max_location_age_s, s.max_open_jobs
    from public.pickup_requests r
    join public.dispatch_settings s on s.country_code = r.country_code
    where r.id = p_request_id
  ),
  cand as (
    select rd.profile_id as rider_id,
           private.distance_m(req.pickup_lat, req.pickup_lng, p.lat, p.lng) as d,
           (select count(*) from public.pickup_requests a
             where a.rider_id = rd.profile_id and a.status = 'ASSIGNED') as open_jobs
    from req
    join public.riders rd on rd.active
    join public.rider_presence p on p.rider_id = rd.profile_id
    where p.online
      and p.lat is not null
      and p.recorded_at > now() - make_interval(secs => req.max_location_age_s)
      and req.weight_grams <= private.vehicle_max_grams(rd.vehicle)
      and (req.cod_amount_minor = 0 or coalesce(private.rider_cash_status(rd.profile_id), 'OK') <> 'LOCKED')
  )
  select c.rider_id, round(c.d)::int
  from cand c, req
  where c.d <= p_radius_m and c.open_jobs < req.max_open_jobs
  order by c.d, c.open_jobs;
$$;

-- ---------------------------------------------------------------------------
-- RLS: riders see their own cash; sellers their payable and payouts; node staff
-- their node's cash and deposits; finance and admins everything.
-- ---------------------------------------------------------------------------
create function private.my_ledger_account_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select a.id from public.ledger_accounts a
  where a.rider_id = (select auth.uid())
     or a.seller_id in (select private.my_seller_ids())
     or a.node_id in (select private.my_node_ids())
     or private.has_any_role(array['finance', 'super_admin', 'admin']::public.app_role[]);
$$;
revoke all on function private.my_ledger_account_ids() from public, anon;
grant execute on function private.my_ledger_account_ids() to authenticated;

alter table public.money_settings       enable row level security;
alter table public.ledger_accounts      enable row level security;
alter table public.journals             enable row level security;
alter table public.ledger_entries       enable row level security;
alter table public.cash_deposits        enable row level security;
alter table public.counter_transactions enable row level security;
alter table public.payouts              enable row level security;
alter table public.payout_items         enable row level security;

grant select on public.money_settings, public.ledger_accounts, public.journals, public.ledger_entries,
  public.cash_deposits, public.counter_transactions, public.payouts, public.payout_items to authenticated;

create policy money_settings_read on public.money_settings for select to authenticated using (true);
create policy ledger_accounts_read on public.ledger_accounts for select to authenticated
  using (id in (select private.my_ledger_account_ids()));
create policy ledger_entries_read on public.ledger_entries for select to authenticated
  using (account_id in (select private.my_ledger_account_ids()));
create policy journals_read on public.journals for select to authenticated using (
  (select private.has_any_role(array['finance', 'super_admin', 'admin']::public.app_role[]))
);
create policy cash_deposits_read on public.cash_deposits for select to authenticated using (
  rider_id = (select auth.uid()) or node_id in (select private.my_node_ids())
  or (select private.has_any_role(array['finance', 'super_admin', 'admin']::public.app_role[]))
);
create policy counter_tx_read on public.counter_transactions for select to authenticated using (
  node_id in (select private.my_node_ids())
  or (select private.has_any_role(array['finance', 'super_admin', 'admin']::public.app_role[]))
);
create policy payouts_read on public.payouts for select to authenticated using (
  seller_id in (select private.my_seller_ids())
  or (select private.has_any_role(array['finance', 'super_admin', 'admin']::public.app_role[]))
);
create policy payout_items_read on public.payout_items for select to authenticated using (
  payout_id in (select p.id from public.payouts p)
);
