-- T-520 (ADR 0037, founder decision 24 Dec 2026): the delivery promise.
-- A seller parcel is promised for a date counted in working days (Mon–Sat) from its pickup day
-- (local time). Delivered more than one working day after that date, its full delivery fee is
-- credited to the seller automatically and paid in the next COD payout:
--     Dr COMPENSATION_EXPENSE   Cr SELLER_PAYABLE        (once per parcel, idempotent)
-- No credit when a failed attempt had a buyer or address reason, or the parcel was on hold.
-- Mirrors packages/domain/src/delivery-promise.ts. No change to the parcel state machine.

create table public.delivery_promise_days (
  service  public.service_type primary key,
  days     int not null check (days between 0 and 14)
);
insert into public.delivery_promise_days (service, days) values
  ('on_demand', 0), ('intra_city', 1), ('inter_city', 3), ('partner', 4);
alter table public.delivery_promise_days enable row level security;
create policy promise_days_read on public.delivery_promise_days for select to anon, authenticated using (true);
grant select on public.delivery_promise_days to anon, authenticated;

create table public.late_delivery_credits (
  parcel_id     uuid primary key references public.parcels (id),
  seller_id     uuid not null references public.sellers (id),
  promised_on   date not null,
  delivered_on  date not null,
  credit_minor  bigint not null check (credit_minor > 0),
  journal_id    bigint not null references public.journals (id),
  created_at    timestamptz not null default now()
);
create index late_delivery_credits_seller on public.late_delivery_credits (seller_id, created_at);
alter table public.late_delivery_credits enable row level security;
create policy late_credits_read on public.late_delivery_credits for select to authenticated using (
  seller_id in (select private.my_seller_ids())
  or (select private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[])));
grant select on public.late_delivery_credits to authenticated;

-- Working days (Sunday off) after a date; never lands on a Sunday.
create function private.add_working_days(p_day date, p_days int) returns date
language plpgsql immutable set search_path = '' as $$
declare d date := p_day; left_ int := greatest(0, coalesce(p_days, 0));
begin
  while left_ > 0 loop
    d := d + 1;
    if extract(isodow from d) <> 7 then left_ := left_ - 1; end if;
  end loop;
  while extract(isodow from d) = 7 loop d := d + 1; end loop;
  return d;
end $$;

-- The promised delivery date of a parcel, or null before pickup.
create function private.delivery_promise_on(p_parcel uuid) returns date
language sql stable security definer set search_path = '' as $$
  select private.add_working_days(
           (min(e.occurred_at) at time zone c.default_timezone)::date, pd.days)
  from public.parcels p
  join public.countries c on c.code = p.country_code
  join public.delivery_promise_days pd on pd.service = p.service
  join public.parcel_events e on e.parcel_id = p.id and e.to_state = 'PICKED'
  where p.id = p_parcel
  group by c.default_timezone, pd.days
$$;
revoke all on function private.add_working_days(date, int), private.delivery_promise_on(uuid) from public, anon;

create function private.parcels_late_credit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare promised date; delivered date; jid bigint;
begin
  if new.seller_id is null or new.delivery_fee_minor <= 0 then return new; end if;
  promised := private.delivery_promise_on(new.id);
  if promised is null then return new; end if;
  select (coalesce(new.delivered_at, now()) at time zone c.default_timezone)::date into delivered
  from public.countries c where c.code = new.country_code;
  if delivered <= private.add_working_days(promised, 1) then return new; end if;
  if exists (select 1 from public.parcel_events e where e.parcel_id = new.id
             and (e.to_state = 'ON_HOLD'
                  or (e.event_type = 'attempt_failed' and e.reason_code in
                      ('buyer_unreachable', 'buyer_refused', 'buyer_rescheduled', 'cash_not_ready', 'address_not_found')))) then
    return new;
  end if;
  jid := private.post_journal('late_delivery_credit', new.currency, jsonb_build_array(
      jsonb_build_object('account', private.ledger_account('COMPENSATION_EXPENSE', new.currency), 'amount', new.delivery_fee_minor),
      jsonb_build_object('account', private.ledger_account('SELLER_PAYABLE', new.currency, p_seller => new.seller_id), 'amount', -new.delivery_fee_minor)),
    new.id, new.awb, 'Late delivery: fee credited', 'late_credit:' || new.id);
  insert into public.late_delivery_credits (parcel_id, seller_id, promised_on, delivered_on, credit_minor, journal_id)
  values (new.id, new.seller_id, promised, delivered, new.delivery_fee_minor, jid)
  on conflict (parcel_id) do nothing;
  return new;
end $$;

create trigger parcels_late_credit after update of state on public.parcels
  for each row when (new.state = 'DELIVERED' and old.state is distinct from 'DELIVERED')
  execute function private.parcels_late_credit();

-- Public tracking now shows the promised date (rate limits unchanged).
create or replace function public.track_parcel(p_awb text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_awb text := upper(regexp_replace(coalesce(p_awb, ''), '[^0-9A-Za-z]', '', 'g'));
  hdrs jsonb := coalesce(nullif(current_setting('request.headers', true), '')::jsonb, '{}'::jsonb);
  caller text := coalesce(hdrs ->> 'cf-connecting-ip', split_part(hdrs ->> 'x-forwarded-for', ',', 1), 'unknown');
  p public.parcels%rowtype;
begin
  if v_awb !~ '^RE[A-Z]{2}[0-9]{10}$'
     or private.luhn_check_digit(substr(v_awb, 5, 9))::text <> substr(v_awb, 14, 1) then
    return jsonb_build_object('found', false, 'error', 'INVALID_AWB');
  end if;
  if not private.track_hit('caller:' || md5(caller), 300) or not private.track_hit('awb:' || v_awb, 30) then
    return jsonb_build_object('found', false, 'error', 'RATE_LIMITED');
  end if;

  select * into p from public.parcels x where x.awb = v_awb;
  if p.id is null then
    return jsonb_build_object('found', false);
  end if;

  return jsonb_build_object(
    'found', true,
    'awb', p.awb,
    'state', p.state,
    'origin_city', (select c.name from public.nodes n join public.cities c on c.id = n.city_id where n.id = p.origin_node_id),
    'destination_city', (select c.name from public.cities c where c.id = p.receiver_city_id),
    'delivered_at', p.delivered_at,
    -- T-520: the promised delivery date, and whether the fee was credited for lateness
    'promised_on', private.delivery_promise_on(p.id),
    'late_credited', exists (select 1 from public.late_delivery_credits l where l.parcel_id = p.id),
    -- T-156: the bus or truck leg, once the parcel is on a manifest (bilty and carrier name only)
    'linehaul', (
      select jsonb_build_object('bilty', m.bilty_number, 'carrier', o.name, 'status', m.status)
      from public.crate_parcels cp
      join public.manifest_crates mc on mc.crate_id = cp.crate_id
      join public.manifests m on m.id = mc.manifest_id and m.status <> 'DRAFT'
      left join public.carrier_contracts cc on cc.id = m.carrier_contract_id
      left join public.transport_operators o on o.id = cc.operator_id
      where cp.parcel_id = p.id
      order by m.locked_at desc nulls last limit 1),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object('state', e.to_state, 'at', e.occurred_at, 'city', c.name) order by e.occurred_at, e.id)
      from public.parcel_events e
      left join public.nodes n on n.id = e.node_id
      left join public.cities c on c.id = n.city_id
      where e.parcel_id = p.id and e.to_state is not null
    ), '[]'::jsonb));
end $$;
