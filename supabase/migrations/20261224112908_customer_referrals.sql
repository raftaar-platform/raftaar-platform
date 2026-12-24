-- T-074 (customers, ADR 0038; design approved by the founder 24 Dec 2026). Mirrors
-- CUSTOMER_REFERRAL in packages/domain/src/referral.ts.
--   * Each signed-in customer has a code (RC-XXXXXX). A new customer enters one before their first
--     home-pickup booking, within 30 days of signing up, and gets Rs 50 credit at once.
--   * Up to Rs 50 of credit comes off each booking's price (customer_book_pickup), so the rider and the
--     counter collect Rs 50 less; when the fee is collected the credit is used up in the ledger
--     (Dr NODE_CASH or COMPANY_BANK for the cash + Dr CUSTOMER_CREDIT for the credit / Cr revenue
--     and tax as before: revenue and tax are unchanged).
--   * The referrer gets Rs 50 credit when the new customer's first booking is delivered and paid.
--     At most 10 rewarded referrals per referrer per calendar month.
--   * Grants: Dr REFERRAL_EXPENSE / Cr CUSTOMER_CREDIT. A cancelled unpaid booking gives the
--     credit back.
--   * Blocked: own code, rings (A -> B after B -> A). Phone and email are one per account.

create table public.customer_referral_codes (
  profile_id  uuid primary key references public.profiles (id),
  code        text not null unique check (code ~ '^RC-[A-HJ-NP-Z2-9]{6}$'),
  created_at  timestamptz not null default now()
);

create table public.customer_referrals (
  referred_profile_id  uuid primary key references public.profiles (id),
  referrer_profile_id  uuid not null references public.profiles (id),
  code                 text not null,
  status               text not null default 'PENDING' check (status in ('PENDING', 'REWARDED', 'CAPPED')),
  rewarded_at          timestamptz,
  created_at           timestamptz not null default now(),
  check (referred_profile_id <> referrer_profile_id)
);
create index customer_referrals_referrer on public.customer_referrals (referrer_profile_id, rewarded_at);

-- The customer's credit: grants (+), uses on a booking (-), give-backs when a booking is cancelled (+).
create table public.customer_credits (
  id                  bigint generated always as identity primary key,
  profile_id          uuid not null references public.profiles (id),
  kind                text not null check (kind in ('NEWCOMER', 'REFERRER', 'USE', 'GIVE_BACK')),
  amount_minor        bigint not null check (amount_minor <> 0),
  parcel_id           uuid references public.parcels (id),
  referred_profile_id uuid references public.customer_referrals (referred_profile_id),
  journal_id          bigint references public.journals (id),
  created_at          timestamptz not null default now(),
  check ((kind in ('NEWCOMER', 'REFERRER', 'GIVE_BACK')) = (amount_minor > 0)),
  check (kind not in ('NEWCOMER', 'REFERRER') or (referred_profile_id is not null and journal_id is not null)),
  check (kind not in ('USE', 'GIVE_BACK') or parcel_id is not null)
);
create unique index customer_credits_grant_once on public.customer_credits (referred_profile_id, kind)
  where kind in ('NEWCOMER', 'REFERRER');
create unique index customer_credits_parcel_once on public.customer_credits (parcel_id, kind)
  where kind in ('USE', 'GIVE_BACK');
create index customer_credits_profile on public.customer_credits (profile_id);

alter table public.customer_referral_codes enable row level security;
alter table public.customer_referrals enable row level security;
alter table public.customer_credits enable row level security;
create policy crcode_read on public.customer_referral_codes for select to authenticated using (
  profile_id = (select auth.uid())
  or (select private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[])));
create policy cref_read on public.customer_referrals for select to authenticated using (
  referrer_profile_id = (select auth.uid()) or referred_profile_id = (select auth.uid())
  or (select private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[])));
create policy ccredit_read on public.customer_credits for select to authenticated using (
  profile_id = (select auth.uid())
  or (select private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[])));
grant select on public.customer_referral_codes, public.customer_referrals, public.customer_credits to authenticated;

create function private.customer_credit_balance(p_profile uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(amount_minor), 0)::bigint from public.customer_credits where profile_id = p_profile
$$;

create function private.grant_customer_credit(p_referred uuid, p_kind text, p_profile uuid, p_amount bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare cur char(3); jid bigint;
begin
  if exists (select 1 from public.customer_credits where referred_profile_id = p_referred and kind = p_kind) then return; end if;
  select c.currency into cur from public.profiles p join public.countries c on c.code = p.country_code where p.id = p_profile;
  jid := private.post_journal('customer_referral', cur, jsonb_build_array(
      jsonb_build_object('account', private.ledger_account('REFERRAL_EXPENSE', cur), 'amount', p_amount),
      jsonb_build_object('account', private.ledger_account('CUSTOMER_CREDIT', cur), 'amount', -p_amount)),
    null, p_kind, 'Customer referral credit', 'customer_referral:' || p_referred || ':' || p_kind);
  insert into public.customer_credits (profile_id, kind, amount_minor, referred_profile_id, journal_id)
  values (p_profile, p_kind, p_amount, p_referred, jid);
end $$;

-- Customer: my code (made on first ask).
create function public.my_customer_referral_code() returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); c text; alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; b bytea; i int; tries int := 0;
begin
  if me is null then raise exception 'SIGN_IN_REQUIRED' using errcode = 'insufficient_privilege'; end if;
  select code into c from public.customer_referral_codes where profile_id = me;
  if found then return c; end if;
  loop
    b := extensions.gen_random_bytes(6); c := 'RC-';
    for i in 0..5 loop c := c || substr(alphabet, (get_byte(b, i) % 32) + 1, 1); end loop;
    begin
      insert into public.customer_referral_codes (profile_id, code) values (me, c);
      return c;
    exception when unique_violation then
      tries := tries + 1;
      if tries > 5 then raise; end if;
      if exists (select 1 from public.customer_referral_codes where profile_id = me) then
        return (select code from public.customer_referral_codes where profile_id = me);
      end if;
    end;
  end loop;
end $$;

-- New customer: enter a code; Rs 50 credit at once.
create function public.apply_customer_referral_code(p_code text) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); prof public.profiles; c public.customer_referral_codes;
  v_code text := upper(btrim(coalesce(p_code, '')));
begin
  if me is null then raise exception 'SIGN_IN_REQUIRED' using errcode = 'insufficient_privilege'; end if;
  select * into prof from public.profiles where id = me for update;
  if v_code ~ '^RC[A-HJ-NP-Z2-9]{6}$' then v_code := 'RC-' || substr(v_code, 3); end if;
  if v_code !~ '^RC-[A-HJ-NP-Z2-9]{6}$' then return 'code'; end if;
  if exists (select 1 from public.customer_referrals where referred_profile_id = me) then return 'already'; end if;
  if prof.created_at < now() - interval '30 days'
     or exists (select 1 from public.parcels where booked_via = 'customer_web' and created_by = me) then
    return 'too_late';
  end if;
  select * into c from public.customer_referral_codes where code = v_code;
  if not found then return 'code'; end if;
  if c.profile_id = me then return 'self'; end if;
  if exists (select 1 from public.customer_referrals where referred_profile_id = c.profile_id and referrer_profile_id = me) then
    return 'ring';
  end if;
  insert into public.customer_referrals (referred_profile_id, referrer_profile_id, code) values (me, c.profile_id, v_code);
  perform private.grant_customer_credit(me, 'NEWCOMER', me, 5000);
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'customer_referral.applied', 'profile', me::text, jsonb_build_object('referrer', c.profile_id));
  return 'ok';
end $$;

-- First home-pickup booking delivered and paid: Rs 50 to the referrer (10 a month).
create function private.parcels_customer_referral() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r public.customer_referrals;
begin
  if new.booked_via <> 'customer_web' or not new.prepaid_at_counter or new.created_by is null then return new; end if;
  select * into r from public.customer_referrals where referred_profile_id = new.created_by and status = 'PENDING' for update;
  if not found then return new; end if;
  if (select count(*) from public.customer_referrals where referrer_profile_id = r.referrer_profile_id
      and status = 'REWARDED' and rewarded_at >= date_trunc('month', now())) >= 10 then
    update public.customer_referrals set status = 'CAPPED' where referred_profile_id = r.referred_profile_id;
    return new;
  end if;
  perform private.grant_customer_credit(r.referred_profile_id, 'REFERRER', r.referrer_profile_id, 5000);
  update public.customer_referrals set status = 'REWARDED', rewarded_at = now() where referred_profile_id = r.referred_profile_id;
  return new;
end $$;
create trigger parcels_customer_referral after update of state on public.parcels
  for each row when (new.state = 'DELIVERED' and old.state is distinct from 'DELIVERED')
  execute function private.parcels_customer_referral();

-- A cancelled booking that was never paid gives its credit back.
create function private.parcels_customer_credit_back() returns trigger
language plpgsql security definer set search_path = '' as $$
declare used bigint;
begin
  if new.booked_via <> 'customer_web' or new.prepaid_at_counter then return new; end if;
  select -amount_minor into used from public.customer_credits where parcel_id = new.id and kind = 'USE';
  if used is null then return new; end if;
  insert into public.customer_credits (profile_id, kind, amount_minor, parcel_id)
  values (new.created_by, 'GIVE_BACK', used, new.id) on conflict do nothing;
  return new;
end $$;
create trigger parcels_customer_credit_back after update of state on public.parcels
  for each row when (new.state = 'CANCELLED' and old.state is distinct from 'CANCELLED')
  execute function private.parcels_customer_credit_back();

-- Booking and fee collection: same bodies as before (T-122), with the credit applied.
create or replace function public.customer_book_pickup(
  p_sender_name text, p_sender_phone text, p_pickup_address text, p_pickup_city uuid,
  p_receiver_name text, p_receiver_phone text, p_receiver_address text, p_receiver_city uuid,
  p_weight_g int, p_date date, p_slot public.pickup_slot, p_booking_key text,
  p_receiver_email text default null, p_note text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  prof public.profiles;
  walk public.sellers;
  existing public.parcels;
  origin uuid;
  svc public.service_type;
  q jsonb;
  total bigint;
  credit bigint;
  new_awb text;
  pid uuid;
  pick uuid;
  pref text;
  today date := private.pk_now()::date;
  st public.email_settings;
  addr text := btrim(coalesce(p_pickup_address, ''));
begin
  if me is null then
    raise exception 'SIGN_IN_REQUIRED' using errcode = 'insufficient_privilege';
  end if;
  select * into prof from public.profiles where id = me;
  select * into walk from public.sellers s where s.is_walk_in
    and s.country_code = (select country_code from public.cities where id = p_pickup_city);
  if not found then
    raise exception 'AREA_NOT_SERVED' using errcode = 'check_violation';
  end if;
  if p_booking_key is null or p_booking_key !~ '^[A-Za-z0-9-]{8,64}$' then
    raise exception 'BOOKING_KEY_REQUIRED' using errcode = 'check_violation';
  end if;
  -- Double tap or retry after a lost answer: give the first booking back (same person only).
  select * into existing from public.parcels where seller_id = walk.id and booking_key = p_booking_key;
  if found then
    if existing.created_by <> me then
      raise exception 'BOOKING_KEY_REQUIRED' using errcode = 'check_violation';
    end if;
    select sp.ref into pref from public.seller_pickup_parcels x join public.seller_pickups sp on sp.id = x.pickup_id
    where x.parcel_id = existing.id;
    return jsonb_build_object('awb', existing.awb, 'ref', pref, 'repeat', true,
      'total_minor', (existing.price_quote ->> 'total_minor')::bigint - coalesce((existing.price_quote ->> 'credit_minor')::bigint, 0),
      'credit_minor', coalesce((existing.price_quote ->> 'credit_minor')::bigint, 0));
  end if;
  if char_length(btrim(coalesce(p_sender_name, ''))) not between 2 and 120
     or coalesce(p_sender_phone, '') !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception 'SENDER_REQUIRED' using errcode = 'check_violation';
  end if;
  if char_length(addr) not between 10 and 500 then
    raise exception 'PICKUP_ADDRESS_REQUIRED' using errcode = 'check_violation';
  end if;
  if char_length(btrim(coalesce(p_receiver_name, ''))) not between 2 and 120
     or coalesce(p_receiver_phone, '') !~ '^\+[1-9][0-9]{7,14}$'
     or char_length(btrim(coalesce(p_receiver_address, ''))) not between 10 and 500 then
    raise exception 'RECEIVER_REQUIRED' using errcode = 'check_violation';
  end if;
  if p_weight_g is null or p_weight_g < 1 or p_weight_g > 30000 then
    raise exception 'WEIGHT_OUT_OF_RANGE' using errcode = 'check_violation';
  end if;
  if p_date is null or p_date < today or p_date > today + 7 then
    raise exception 'BAD_DATE' using errcode = 'check_violation';
  end if;
  if p_date = today and private.pk_now()::time >= time '12:00' then
    raise exception 'SAME_DAY_CUTOFF' using errcode = 'check_violation';
  end if;
  if p_slot is null then
    raise exception 'BAD_SLOT' using errcode = 'check_violation';
  end if;
  origin := private.delivery_node_for_city(p_pickup_city);
  if origin is null then
    raise exception 'AREA_NOT_SERVED' using errcode = 'check_violation';
  end if;
  if (select country_code from public.cities where id = p_receiver_city) is distinct from walk.country_code then
    raise exception 'UNKNOWN_CITY' using errcode = 'check_violation';
  end if;
  -- Anti-abuse: at most 3 open home-pickup bookings per person.
  if (select count(*) from public.parcels where seller_id = walk.id and booked_via = 'customer_web'
      and created_by = me and state in ('BOOKED', 'CONFIRMED')) >= 3 then
    raise exception 'TOO_MANY_OPEN_BOOKINGS' using errcode = 'check_violation';
  end if;

  svc := case when p_receiver_city = p_pickup_city then 'intra_city' else 'inter_city' end;
  q := private.quote(walk.country_code, svc, p_pickup_city, p_receiver_city, p_weight_g, 0, 0, null, 'walk_in');
  total := (q ->> 'total_minor')::bigint;
  -- T-074: referral credit comes off the price; the rider collects only what is left.
  -- At most Rs 50 per booking, so the rider always collects something (cheapest price is Rs 157).
  credit := greatest(0, least(private.customer_credit_balance(me), 5000, total - 100));
  if credit > 0 then
    q := q || jsonb_build_object('credit_minor', credit, 'pay_minor', total - credit);
  end if;
  total := total - credit;

  new_awb := private.next_awb(walk.country_code);
  insert into public.parcels (
    awb, country_code, seller_id, booked_via, service, origin_node_id,
    receiver_name, receiver_phone, receiver_email, receiver_address, receiver_city_id,
    weight_grams, currency, declared_value_minor, cod_amount_minor, delivery_fee_minor,
    created_by, booking_key, price_quote, sender_name, sender_phone, prepaid_at_counter)
  values (
    new_awb, walk.country_code, walk.id, 'customer_web', svc, origin,
    btrim(p_receiver_name), p_receiver_phone, nullif(lower(btrim(coalesce(p_receiver_email, ''))), ''),
    btrim(p_receiver_address), p_receiver_city,
    p_weight_g, q ->> 'currency', 0, 0, (q ->> 'delivery_fee_minor')::bigint,
    me, p_booking_key, q, btrim(p_sender_name), p_sender_phone, false)
  returning id into pid;
  if credit > 0 then
    insert into public.customer_credits (profile_id, kind, amount_minor, parcel_id) values (me, 'USE', -credit, pid);
  end if;

  insert into public.seller_pickups (seller_id, pickup_date, slot, address, phone, note, parcel_count, created_by)
  values (walk.id, p_date, p_slot, addr, p_sender_phone,
    left('Home pickup for ' || btrim(p_sender_name) || '. Collect fee Rs ' || (total / 100)::text
         || coalesce('. ' || nullif(btrim(p_note), ''), ''), 300), 1, me)
  returning id, ref into pick, pref;
  insert into public.seller_pickup_parcels (pickup_id, parcel_id) values (pick, pid);

  select * into st from public.email_settings where id;
  if prof.email is not null then
    insert into public.notifications (channel, recipient_id, recipient_email, template, locale, payload, dedupe_key)
    values ('EMAIL', me, prof.email, 'customer_pickup_booked', coalesce(prof.preferred_locale, 'ur'),
      jsonb_build_object('name', btrim(p_sender_name), 'awb', new_awb, 'date', to_char(p_date, 'DD Mon YYYY'),
        'slot', p_slot::text, 'address', addr, 'fee', 'Rs ' || to_char(total / 100.0, 'FM999,999,990'),
        'link', coalesce(st.app_url, 'https://raftaarexpress.pk') || '/track?awb=' || new_awb),
      'customer_pickup_booked:' || pid::text);
  end if;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'customer_pickup_booked', 'parcel', pid::text,
    jsonb_build_object('awb', new_awb, 'pickup', pref, 'total_minor', total, 'date', p_date, 'slot', p_slot));
  return jsonb_build_object('awb', new_awb, 'ref', pref, 'repeat', false, 'total_minor', total, 'credit_minor', credit, 'quote', q);
end $$;


create or replace function public.collect_customer_fee(
  p_node uuid, p_awb text, p_method text, p_wallet_provider text default null, p_wallet_ref text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  p public.parcels;
  tx public.counter_transactions;
  total bigint;
  tax bigint;
  credit bigint;
  cur char(3);
  dr uuid;
  jid bigint;
  ref text := nullif(upper(btrim(coalesce(p_wallet_ref, ''))), '');
begin
  if not private.can_work_node(p_node) then
    raise exception 'NOT_STAFF_AT_THIS_NODE' using errcode = 'insufficient_privilege';
  end if;
  select * into p from public.parcels where awb = upper(btrim(coalesce(p_awb, ''))) and booked_via = 'customer_web' for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'no_data_found';
  end if;
  -- Second press or a retry after a lost answer: give the receipt back, take nothing twice.
  if p.prepaid_at_counter then
    select * into tx from public.counter_transactions where parcel_id = p.id;
    if tx.node_id = p_node then
      return jsonb_build_object('awb', p.awb, 'repeat', true, 'receipt_no', tx.receipt_no, 'total_minor', tx.amount_minor);
    end if;
    raise exception 'ALREADY_PAID' using errcode = 'check_violation';
  end if;
  if p.state not in ('BOOKED', 'CONFIRMED', 'PICKED') then
    raise exception 'NOT_COLLECTABLE' using errcode = 'check_violation';
  end if;
  if p_method not in ('cash', 'wallet') then
    raise exception 'BAD_METHOD' using errcode = 'check_violation';
  end if;
  if p_method = 'wallet' and (p_wallet_provider not in ('jazzcash', 'easypaisa') or ref is null or ref !~ '^[A-Z0-9-]{6,40}$') then
    raise exception 'WALLET_DETAILS_REQUIRED' using errcode = 'check_violation';
  end if;
  total := (p.price_quote ->> 'total_minor')::bigint;
  credit := coalesce((p.price_quote ->> 'credit_minor')::bigint, 0);
  tax := coalesce((p.price_quote ->> 'tax_minor')::bigint, 0);
  cur := p.currency;

  dr := case when p_method = 'cash' then private.ledger_account('NODE_CASH', cur, p_node => p_node)
             else private.ledger_account('COMPANY_BANK', cur) end;
  jid := private.post_journal('counter_payment', cur, jsonb_build_array(
      jsonb_build_object('account', dr, 'amount', total - credit),
      jsonb_build_object('account', private.ledger_account('DELIVERY_REVENUE', cur), 'amount', -(total - tax)))
    || case when credit > 0 then jsonb_build_array(
      jsonb_build_object('account', private.ledger_account('CUSTOMER_CREDIT', cur), 'amount', credit)) else '[]'::jsonb end
    || case when tax > 0 then jsonb_build_array(
      jsonb_build_object('account', private.ledger_account('TAX_PAYABLE', cur), 'amount', -tax)) else '[]'::jsonb end,
    p.id, p.awb, null, 'counter:' || p.id::text);
  insert into public.counter_transactions (node_id, parcel_id, amount_minor, currency, method, taken_by, journal_id,
    wallet_provider, wallet_ref)
  values (p_node, p.id, total - credit, cur, p_method, me, jid,
    case when p_method = 'wallet' then p_wallet_provider end, case when p_method = 'wallet' then ref end)
  returning * into tx;
  update public.parcels set prepaid_at_counter = true where id = p.id;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'customer_fee_collected', 'parcel', p.id::text,
    jsonb_build_object('awb', p.awb, 'node', p_node, 'total_minor', total - credit, 'credit_minor', credit, 'method', p_method, 'receipt_no', tx.receipt_no));
  return jsonb_build_object('awb', p.awb, 'repeat', false, 'receipt_no', tx.receipt_no, 'total_minor', total - credit, 'credit_minor', credit, 'method', p_method);
end $$;

-- My bookings: show what is left to pay after credit.
create or replace function public.my_customer_bookings() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'awb', p.awb, 'state', p.state, 'created_at', p.created_at, 'receiver_name', p.receiver_name,
    'receiver_city', c.name,
    'total_minor', (p.price_quote ->> 'total_minor')::bigint - coalesce((p.price_quote ->> 'credit_minor')::bigint, 0),
    'credit_minor', coalesce((p.price_quote ->> 'credit_minor')::bigint, 0), 'paid', p.prepaid_at_counter,
    'pickup_ref', sp.ref, 'pickup_date', sp.pickup_date, 'slot', sp.slot) order by p.created_at desc), '[]'::jsonb)
  from public.parcels p
  join public.cities c on c.id = p.receiver_city_id
  left join public.seller_pickup_parcels x on x.parcel_id = p.id
  left join public.seller_pickups sp on sp.id = x.pickup_id
  where p.booked_via = 'customer_web' and p.created_by = (select auth.uid())
    and p.created_at > now() - interval '180 days'
$$;

revoke all on function private.customer_credit_balance(uuid), private.grant_customer_credit(uuid, text, uuid, bigint)
  from public, anon, authenticated;
revoke all on function public.my_customer_referral_code(), public.apply_customer_referral_code(text) from public, anon;
grant execute on function public.my_customer_referral_code(), public.apply_customer_referral_code(text) to authenticated;
