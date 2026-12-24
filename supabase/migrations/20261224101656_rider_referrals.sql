-- T-074 (riders) (ADR 0038): rider referrals. Mirrors RIDER_REFERRAL in packages/domain/src/referral.ts.
--   * Each rider has a code (RD-XXXXXX). A new rider applies one within 30 days of joining,
--     before their first delivery.
--   * Blocked at apply: same person, same phone, shared CNIC, or a ring. Cap: 5 rewarded
--     referrals per referrer per calendar month.
--   * New rider: Rs 500 at the 50th delivery within 60 days of joining.
--   * Referrer: Rs 1,500 when the new rider reaches 100 deliveries within 30 days of joining;
--     held 14 days, released by the daily job only if the new rider has no cash left to hand in
--     (otherwise flagged for finance).
--   * Paid through the normal rider payout: Dr REFERRAL_EXPENSE / Cr RIDER_EARNINGS.
--   * Deliveries counted: parcels delivered by the rider plus on-demand local jobs.
--   * The research's "rating 4.5 or more" condition waits for rider ratings (not built yet).

create table public.rider_referral_codes (
  rider_id    uuid primary key references public.riders (profile_id),
  code        text not null unique check (code ~ '^RD-[A-HJ-NP-Z2-9]{6}$'),
  created_at  timestamptz not null default now()
);

create table public.rider_referrals (
  referred_rider_id  uuid primary key references public.riders (profile_id),
  referrer_rider_id  uuid not null references public.riders (profile_id),
  code               text not null,
  status             text not null default 'PENDING'
                     check (status in ('PENDING', 'HELD', 'RELEASED', 'BLOCKED', 'EXPIRED')),
  flags              text[] not null default '{}',
  qualified_at       timestamptz,
  release_after      timestamptz,
  released_at        timestamptz,
  decided_by         uuid references public.profiles (id),
  decision_note      text check (decision_note is null or length(decision_note) <= 300),
  created_at         timestamptz not null default now(),
  check (referred_rider_id <> referrer_rider_id)
);
create index rider_referrals_referrer on public.rider_referrals (referrer_rider_id, qualified_at);

create table public.rider_referral_credits (
  id                 bigint generated always as identity primary key,
  referred_rider_id  uuid not null references public.rider_referrals (referred_rider_id),
  kind               text not null check (kind in ('NEWCOMER', 'REFERRER')),
  rider_id           uuid not null references public.riders (profile_id),
  amount_minor       bigint not null check (amount_minor > 0),
  journal_id         bigint not null references public.journals (id),
  created_at         timestamptz not null default now(),
  unique (referred_rider_id, kind)
);

alter table public.rider_referral_codes enable row level security;
alter table public.rider_referrals enable row level security;
alter table public.rider_referral_credits enable row level security;
create policy rrcode_read on public.rider_referral_codes for select to authenticated using (
  rider_id = (select auth.uid())
  or (select private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[])));
create policy rref_read on public.rider_referrals for select to authenticated using (
  referrer_rider_id = (select auth.uid()) or referred_rider_id = (select auth.uid())
  or (select private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[])));
create policy rrcredit_read on public.rider_referral_credits for select to authenticated using (
  rider_id = (select auth.uid())
  or (select private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[])));
grant select on public.rider_referral_codes, public.rider_referrals, public.rider_referral_credits to authenticated;

-- Deliveries a rider has completed (parcels and on-demand local jobs).
create function private.rider_delivery_count(p_rider uuid) returns int
language sql stable security definer set search_path = '' as $$
  select ((select count(*) from public.parcels where assigned_rider_id = p_rider and state = 'DELIVERED')
        + (select count(*) from public.local_jobs where rider_id = p_rider and status = 'DELIVERED'))::int
$$;

-- Rider: my code (made on first ask).
create function public.my_rider_referral_code() returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); c text; alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; b bytea; i int; tries int := 0;
begin
  if me is null or not exists (select 1 from public.riders where profile_id = me) then
    raise exception 'NOT_A_RIDER' using errcode = 'insufficient_privilege';
  end if;
  select code into c from public.rider_referral_codes where rider_id = me;
  if found then return c; end if;
  loop
    b := extensions.gen_random_bytes(6); c := 'RD-';
    for i in 0..5 loop c := c || substr(alphabet, (get_byte(b, i) % 32) + 1, 1); end loop;
    begin
      insert into public.rider_referral_codes (rider_id, code) values (me, c);
      return c;
    exception when unique_violation then
      tries := tries + 1;
      if tries > 5 then raise; end if;
      if exists (select 1 from public.rider_referral_codes where rider_id = me) then
        return (select code from public.rider_referral_codes where rider_id = me);
      end if;
    end;
  end loop;
end $$;

-- New rider: apply a code.
create function public.apply_rider_referral_code(p_code text) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); r public.riders; c public.rider_referral_codes;
  v_code text := upper(btrim(coalesce(p_code, '')));
begin
  select * into r from public.riders where profile_id = me for update;
  if not found then raise exception 'NOT_A_RIDER' using errcode = 'insufficient_privilege'; end if;
  if v_code ~ '^RD[A-HJ-NP-Z2-9]{6}$' then v_code := 'RD-' || substr(v_code, 3); end if;
  if v_code !~ '^RD-[A-HJ-NP-Z2-9]{6}$' then return 'code'; end if;
  if exists (select 1 from public.rider_referrals where referred_rider_id = me) then return 'already'; end if;
  if r.created_at < now() - interval '30 days' or private.rider_delivery_count(me) > 0 then return 'too_late'; end if;
  select * into c from public.rider_referral_codes where code = v_code;
  if not found then return 'code'; end if;
  if not exists (select 1 from public.riders where profile_id = c.rider_id and active) then return 'code'; end if;
  if c.rider_id = me
     or exists (select 1 from public.profiles a join public.profiles b on a.phone = b.phone
                where a.id = c.rider_id and b.id = me and a.phone is not null)
     or exists (select 1 from public.identity_documents a join public.identity_documents b
                on a.number_hash = b.number_hash and a.kind = b.kind
                where a.profile_id = c.rider_id and b.profile_id = me) then
    return 'self';
  end if;
  if exists (select 1 from public.rider_referrals where referred_rider_id = c.rider_id and referrer_rider_id = me) then
    return 'ring';
  end if;
  if (select count(*) from public.rider_referrals where referrer_rider_id = c.rider_id
      and status in ('HELD', 'RELEASED') and qualified_at >= date_trunc('month', now())) >= 5 then
    return 'cap';
  end if;
  insert into public.rider_referrals (referred_rider_id, referrer_rider_id, code) values (me, c.rider_id, v_code);
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'rider_referral.applied', 'rider', me::text, jsonb_build_object('referrer', c.rider_id));
  return 'ok';
end $$;

create function private.post_rider_referral_credit(p_referred uuid, p_kind text, p_rider uuid, p_amount bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare cur char(3); jid bigint;
begin
  if exists (select 1 from public.rider_referral_credits where referred_rider_id = p_referred and kind = p_kind) then
    return;
  end if;
  select c.currency into cur from public.profiles p join public.countries c on c.code = p.country_code where p.id = p_rider;
  jid := private.post_journal('rider_referral', cur, jsonb_build_array(
      jsonb_build_object('account', private.ledger_account('REFERRAL_EXPENSE', cur), 'amount', p_amount),
      jsonb_build_object('account', private.ledger_account('RIDER_EARNINGS', cur, p_rider => p_rider), 'amount', -p_amount)),
    null, p_kind, 'Rider referral reward',
    'rider_referral:' || p_referred || ':' || p_kind);
  insert into public.rider_referral_credits (referred_rider_id, kind, rider_id, amount_minor, journal_id)
  values (p_referred, p_kind, p_rider, p_amount, jid);
end $$;

-- After each delivery by a referred rider: newcomer reward at 50, referrer milestone at 100.
create function private.rider_referral_progress(p_rider uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.rider_referrals; n int; joined timestamptz;
begin
  select * into r from public.rider_referrals where referred_rider_id = p_rider and status in ('PENDING', 'EXPIRED') for update;
  if not found then return; end if;
  select created_at into joined from public.riders where profile_id = p_rider;
  n := private.rider_delivery_count(p_rider);
  if n >= 50 and joined >= now() - interval '60 days' then
    perform private.post_rider_referral_credit(p_rider, 'NEWCOMER', p_rider, 50000);
  end if;
  if r.status = 'PENDING' then
    if joined < now() - interval '30 days' then
      update public.rider_referrals set status = 'EXPIRED' where referred_rider_id = p_rider;
    elsif n >= 100 then
      update public.rider_referrals set status = 'HELD', qualified_at = now(), release_after = now() + interval '14 days'
      where referred_rider_id = p_rider;
    end if;
  end if;
end $$;

create function private.parcels_rider_referral() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.assigned_rider_id is not null then perform private.rider_referral_progress(new.assigned_rider_id); end if;
  return new;
end $$;
create trigger parcels_rider_referral after update of state on public.parcels
  for each row when (new.state = 'DELIVERED' and old.state is distinct from 'DELIVERED')
  execute function private.parcels_rider_referral();

create function private.local_jobs_rider_referral() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.rider_id is not null then perform private.rider_referral_progress(new.rider_id); end if;
  return new;
end $$;
create trigger local_jobs_rider_referral after update of status on public.local_jobs
  for each row when (new.status = 'DELIVERED' and old.status is distinct from 'DELIVERED')
  execute function private.local_jobs_rider_referral();

-- Daily: pay held rewards whose hold is over; a new rider still holding cash is flagged instead.
create function private.release_due_rider_referrals() returns int
language plpgsql security definer set search_path = '' as $$
declare r public.rider_referrals; k int := 0;
begin
  for r in select * from public.rider_referrals where status = 'HELD' and release_after <= now() and flags = '{}' for update skip locked loop
    if private.rider_cash_minor(r.referred_rider_id) <> 0 then
      update public.rider_referrals set flags = array['cash_not_handed_in'] where referred_rider_id = r.referred_rider_id;
      continue;
    end if;
    perform private.post_rider_referral_credit(r.referred_rider_id, 'REFERRER', r.referrer_rider_id, 150000);
    update public.rider_referrals set status = 'RELEASED', released_at = now() where referred_rider_id = r.referred_rider_id;
    k := k + 1;
  end loop;
  return k;
end $$;
select cron.schedule('rider-referral-release', '45 2 * * *', 'select private.release_due_rider_referrals()');

-- Finance: decide a flagged rider reward.
create function public.decide_rider_referral(p_referred uuid, p_approve boolean, p_note text) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_finance(); r public.rider_referrals;
begin
  select * into r from public.rider_referrals where referred_rider_id = p_referred for update;
  if not found then return 'not_found'; end if;
  if r.status <> 'HELD' then return 'not_held'; end if;
  if p_note is null or length(btrim(p_note)) < 5 then return 'note'; end if;
  if p_approve then
    perform private.post_rider_referral_credit(r.referred_rider_id, 'REFERRER', r.referrer_rider_id, 150000);
    update public.rider_referrals set status = 'RELEASED', released_at = now(), decided_by = me, decision_note = btrim(p_note)
    where referred_rider_id = p_referred;
  else
    update public.rider_referrals set status = 'BLOCKED', decided_by = me, decision_note = btrim(p_note)
    where referred_rider_id = p_referred;
  end if;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, case when p_approve then 'rider_referral.approved' else 'rider_referral.blocked' end, 'rider', p_referred::text,
          jsonb_build_object('note', btrim(p_note)));
  return 'ok';
end $$;

revoke all on function private.rider_delivery_count(uuid), private.post_rider_referral_credit(uuid, text, uuid, bigint),
  private.rider_referral_progress(uuid), private.release_due_rider_referrals() from public, anon, authenticated;
revoke all on function public.my_rider_referral_code(), public.apply_rider_referral_code(text),
  public.decide_rider_referral(uuid, boolean, text) from public, anon;
grant execute on function public.my_rider_referral_code(), public.apply_rider_referral_code(text),
  public.decide_rider_referral(uuid, boolean, text) to authenticated;
