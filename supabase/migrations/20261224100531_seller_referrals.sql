-- T-074 (ADR 0038; amounts approved by the founder 24 Dec 2026): seller referrals, sellers first.
-- Mirrors packages/domain/src/referral.ts.
--   * Each seller has a code (RX-XXXXXX). A new seller applies one within 30 days of joining,
--     before their first delivered parcel.
--   * Blocked at apply: same seller or owner, same phone, same pickup address, same CNIC, or a
--     ring (the referrer was referred by this seller). Cap: 10 rewarded referrals a year.
--   * Newcomer: Rs 20 credited on each of the first 10 delivered parcels.
--   * Referrer: Rs 1,000 when the newcomer's 50th parcel is delivered within 60 days of joining;
--     held 14 days, then released automatically unless flagged (shared payout details), in which
--     case finance approves or blocks it.
--   * Credits: Dr REFERRAL_EXPENSE / Cr SELLER_PAYABLE, paid in the next COD payout; one journal
--     per credit (idempotent).

create table public.referral_codes (
  seller_id   uuid primary key references public.sellers (id),
  code        text not null unique check (code ~ '^RX-[A-HJ-NP-Z2-9]{6}$'),
  created_at  timestamptz not null default now()
);

create table public.seller_referrals (
  referred_seller_id  uuid primary key references public.sellers (id),
  referrer_seller_id  uuid not null references public.sellers (id),
  code                text not null,
  status              text not null default 'PENDING'
                      check (status in ('PENDING', 'HELD', 'RELEASED', 'BLOCKED', 'EXPIRED')),
  flags               text[] not null default '{}',
  qualified_at        timestamptz,
  release_after       timestamptz,
  released_at         timestamptz,
  decided_by          uuid references public.profiles (id),
  decision_note       text check (decision_note is null or length(decision_note) <= 300),
  created_at          timestamptz not null default now(),
  check (referred_seller_id <> referrer_seller_id)
);
create index seller_referrals_referrer on public.seller_referrals (referrer_seller_id, created_at);

create table public.referral_credits (
  id            bigint generated always as identity primary key,
  referred_seller_id uuid not null references public.seller_referrals (referred_seller_id),
  kind          text not null check (kind in ('NEWCOMER', 'REFERRER')),
  seller_id     uuid not null references public.sellers (id),
  parcel_id     uuid references public.parcels (id),
  amount_minor  bigint not null check (amount_minor > 0),
  journal_id    bigint not null references public.journals (id),
  created_at    timestamptz not null default now()
);
create unique index referral_credits_once on public.referral_credits (referred_seller_id, kind, coalesce(parcel_id, '00000000-0000-0000-0000-000000000000'::uuid));

alter table public.referral_codes enable row level security;
alter table public.seller_referrals enable row level security;
alter table public.referral_credits enable row level security;
create policy refcode_read on public.referral_codes for select to authenticated using (
  seller_id in (select private.my_seller_ids())
  or (select private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[])));
create policy referral_read on public.seller_referrals for select to authenticated using (
  referrer_seller_id in (select private.my_seller_ids()) or referred_seller_id in (select private.my_seller_ids())
  or (select private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[])));
create policy refcredit_read on public.referral_credits for select to authenticated using (
  seller_id in (select private.my_seller_ids())
  or (select private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[])));
grant select on public.referral_codes, public.seller_referrals, public.referral_credits to authenticated;

-- Seller: my code (made on first ask).
create function public.my_referral_code(p_seller uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare c text; alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; b bytea; i int; tries int := 0;
begin
  if p_seller is null or p_seller not in (select private.my_seller_ids()) then
    raise exception 'NOT_YOUR_SELLER' using errcode = 'insufficient_privilege';
  end if;
  select code into c from public.referral_codes where seller_id = p_seller;
  if found then return c; end if;
  loop
    b := extensions.gen_random_bytes(6); c := 'RX-';
    for i in 0..5 loop c := c || substr(alphabet, (get_byte(b, i) % 32) + 1, 1); end loop;
    begin
      insert into public.referral_codes (seller_id, code) values (p_seller, c);
      return c;
    exception when unique_violation then
      tries := tries + 1;
      if tries > 5 then raise; end if;
      if exists (select 1 from public.referral_codes where seller_id = p_seller) then
        return (select code from public.referral_codes where seller_id = p_seller);
      end if;
    end;
  end loop;
end $$;

-- Does any owner of seller A share a CNIC with an owner of seller B?
create function private.sellers_share_identity(p_a uuid, p_b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.role_assignments ra join public.role_assignments rb on ra.profile_id = rb.profile_id
    where ra.seller_id = p_a and rb.seller_id = p_b and ra.revoked_at is null and rb.revoked_at is null)
  or exists (
    select 1 from public.role_assignments ra join public.identity_documents da on da.profile_id = ra.profile_id
    join public.identity_documents db on db.number_hash = da.number_hash and db.kind = da.kind
    join public.role_assignments rb on rb.profile_id = db.profile_id
    where ra.seller_id = p_a and rb.seller_id = p_b and ra.revoked_at is null and rb.revoked_at is null)
$$;

-- New seller: apply a referral code.
create function public.apply_referral_code(p_seller uuid, p_code text) returns text
language plpgsql security definer set search_path = '' as $$
declare me public.sellers; ref public.sellers; c public.referral_codes;
  v_code text := upper(btrim(coalesce(p_code, '')));
  norm_a text; norm_b text;
begin
  if p_seller is null or p_seller not in (select private.my_seller_ids()) then
    raise exception 'NOT_YOUR_SELLER' using errcode = 'insufficient_privilege';
  end if;
  if v_code ~ '^RX[A-HJ-NP-Z2-9]{6}$' then v_code := 'RX-' || substr(v_code, 3); end if;
  if v_code !~ '^RX-[A-HJ-NP-Z2-9]{6}$' then return 'code'; end if;
  select * into me from public.sellers where id = p_seller for update;
  if exists (select 1 from public.seller_referrals where referred_seller_id = p_seller) then return 'already'; end if;
  if me.created_at < now() - interval '30 days'
     or exists (select 1 from public.parcels where seller_id = p_seller and state = 'DELIVERED') then
    return 'too_late';
  end if;
  select * into c from public.referral_codes where code = v_code;
  if not found then return 'code'; end if;
  select * into ref from public.sellers where id = c.seller_id;
  if ref.status <> 'active' then return 'code'; end if;
  norm_a := regexp_replace(lower(coalesce(ref.pickup_address, '')), '[^a-z0-9]', '', 'g');
  norm_b := regexp_replace(lower(coalesce(me.pickup_address, '')), '[^a-z0-9]', '', 'g');
  if ref.id = me.id or (ref.phone is not null and ref.phone = me.phone)
     or (length(norm_a) >= 10 and norm_a = norm_b) or private.sellers_share_identity(ref.id, me.id) then
    return 'self';
  end if;
  if exists (select 1 from public.seller_referrals where referred_seller_id = ref.id and referrer_seller_id = me.id) then
    return 'ring';
  end if;
  if (select count(*) from public.seller_referrals where referrer_seller_id = ref.id
      and status in ('HELD', 'RELEASED') and qualified_at > now() - interval '1 year') >= 10 then
    return 'cap';
  end if;
  insert into public.seller_referrals (referred_seller_id, referrer_seller_id, code) values (me.id, ref.id, v_code);
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values ((select auth.uid()), 'referral.applied', 'seller', me.id::text, jsonb_build_object('referrer', ref.id));
  return 'ok';
end $$;

create function private.post_referral_credit(p_referred uuid, p_kind text, p_seller uuid, p_parcel uuid, p_amount bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare cur char(3); jid bigint;
begin
  select c.currency into cur from public.sellers s join public.countries c on c.code = s.country_code where s.id = p_seller;
  jid := private.post_journal('referral_credit', cur, jsonb_build_array(
      jsonb_build_object('account', private.ledger_account('REFERRAL_EXPENSE', cur), 'amount', p_amount),
      jsonb_build_object('account', private.ledger_account('SELLER_PAYABLE', cur, p_seller => p_seller), 'amount', -p_amount)),
    p_parcel, p_kind, 'Referral credit',
    'referral:' || p_referred || ':' || p_kind || ':' || coalesce(p_parcel::text, '-'));
  insert into public.referral_credits (referred_seller_id, kind, seller_id, parcel_id, amount_minor, journal_id)
  values (p_referred, p_kind, p_seller, p_parcel, p_amount, jid)
  on conflict do nothing;
end $$;

-- At each delivery of a referred seller's parcel: newcomer credit, and the milestone.
create function private.parcels_referral() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r public.seller_referrals; n int; s public.sellers; flagged text[] := '{}';
begin
  if new.seller_id is null then return new; end if;
  select * into r from public.seller_referrals where referred_seller_id = new.seller_id and status = 'PENDING' for update;
  if not found then return new; end if;
  select * into s from public.sellers where id = new.seller_id;
  select count(*) into n from public.parcels where seller_id = new.seller_id and state = 'DELIVERED';
  -- First 10 deliveries: count credits already given, so a batch of deliveries cannot over-credit.
  if (select count(*) from public.referral_credits where referred_seller_id = r.referred_seller_id and kind = 'NEWCOMER') < 10 then
    perform private.post_referral_credit(r.referred_seller_id, 'NEWCOMER', new.seller_id, new.id, 2000);
  end if;
  if s.created_at < now() - interval '60 days' then
    update public.seller_referrals set status = 'EXPIRED' where referred_seller_id = r.referred_seller_id;
  elsif n >= 50 then
    -- Shared payout details are not proof of fraud (families share accounts) but need a person to look.
    if exists (select 1 from public.seller_payout_accounts a join public.seller_payout_accounts b
               on a.method = b.method and a.account_last4 = b.account_last4
               and lower(btrim(a.account_title)) = lower(btrim(b.account_title))
               where a.seller_id = r.referrer_seller_id and b.seller_id = r.referred_seller_id) then
      flagged := array['shared_payout_account'];
    end if;
    update public.seller_referrals set status = 'HELD', qualified_at = now(), release_after = now() + interval '14 days', flags = flagged
    where referred_seller_id = r.referred_seller_id;
  end if;
  return new;
end $$;
create trigger parcels_referral after update of state on public.parcels
  for each row when (new.state = 'DELIVERED' and old.state is distinct from 'DELIVERED')
  execute function private.parcels_referral();

-- Release unflagged rewards whose hold has ended (daily job; also callable by finance).
create function private.release_due_referrals() returns int
language plpgsql security definer set search_path = '' as $$
declare r public.seller_referrals; k int := 0;
begin
  for r in select * from public.seller_referrals where status = 'HELD' and release_after <= now() and flags = '{}' for update skip locked loop
    perform private.post_referral_credit(r.referred_seller_id, 'REFERRER', r.referrer_seller_id, null, 100000);
    update public.seller_referrals set status = 'RELEASED', released_at = now() where referred_seller_id = r.referred_seller_id;
    k := k + 1;
  end loop;
  return k;
end $$;
select cron.schedule('referral-release', '40 2 * * *', 'select private.release_due_referrals()');

-- Finance: decide a flagged reward (approve pays it now; block stops it).
create function public.decide_referral(p_referred uuid, p_approve boolean, p_note text) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_finance(); r public.seller_referrals;
begin
  select * into r from public.seller_referrals where referred_seller_id = p_referred for update;
  if not found then return 'not_found'; end if;
  if r.status <> 'HELD' then return 'not_held'; end if;
  if p_note is null or length(btrim(p_note)) < 5 then return 'note'; end if;
  if p_approve then
    perform private.post_referral_credit(r.referred_seller_id, 'REFERRER', r.referrer_seller_id, null, 100000);
    update public.seller_referrals set status = 'RELEASED', released_at = now(), decided_by = me, decision_note = btrim(p_note)
    where referred_seller_id = p_referred;
  else
    update public.seller_referrals set status = 'BLOCKED', decided_by = me, decision_note = btrim(p_note)
    where referred_seller_id = p_referred;
  end if;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, case when p_approve then 'referral.approved' else 'referral.blocked' end, 'seller', p_referred::text,
          jsonb_build_object('note', btrim(p_note)));
  return 'ok';
end $$;

revoke all on function private.sellers_share_identity(uuid, uuid), private.post_referral_credit(uuid, text, uuid, uuid, bigint),
  private.release_due_referrals() from public, anon;
revoke all on function public.my_referral_code(uuid), public.apply_referral_code(uuid, text), public.decide_referral(uuid, boolean, text)
  from public, anon;
grant execute on function public.my_referral_code(uuid), public.apply_referral_code(uuid, text), public.decide_referral(uuid, boolean, text)
  to authenticated;
