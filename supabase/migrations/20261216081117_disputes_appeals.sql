-- T-141 (FL-21, ADR 0027): complaint window, evidence uploads and evidence pack, compensation
-- paid through the ledger into the next payout, and one appeal. Founder decisions 16 Dec 2026:
--   * compensation is automatic: the resolver enters the amount (at most the parcel's value);
--     above Rs 5,000 a second admin/finance person approves before it is posted;
--   * one appeal within 7 days, decided by someone other than the first resolver, final;
--   * a seller can open a complaint up to 7 days after delivery or return.

-- 1. Complaint window for sellers (staff and admins are not limited).
create function private.parcel_closed_at(p_parcel uuid) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select case
    when p.state = 'DELIVERED' then coalesce(p.delivered_at,
      (select max(e.occurred_at) from public.parcel_events e where e.parcel_id = p.id))
    when p.state = 'RTO_DELIVERED' then
      (select max(e.occurred_at) from public.parcel_events e where e.parcel_id = p.id)
    else null end
  from public.parcels p where p.id = p_parcel;
$$;

create or replace function public.open_dispute(p_parcel uuid, p_category public.dispute_category, p_description text)
returns public.disputes
language plpgsql security definer set search_path = '' as $$
declare
  d public.disputes%rowtype;
  closed_at timestamptz;
begin
  if not private.can_act_on_parcel(p_parcel) then
    raise exception 'NOT_ALLOWED_FOR_THIS_PARCEL' using errcode = 'insufficient_privilege';
  end if;
  if private.parcel_has_open_dispute(p_parcel) then
    raise exception 'DISPUTE_ALREADY_OPEN' using errcode = 'unique_violation';
  end if;
  closed_at := private.parcel_closed_at(p_parcel);
  if closed_at is not null and closed_at < now() - interval '7 days'
     and not private.has_any_role(array['super_admin', 'admin', 'finance', 'hub_manager', 'hub_staff']::public.app_role[]) then
    raise exception 'DISPUTE_WINDOW_CLOSED' using errcode = 'check_violation';
  end if;
  insert into public.disputes (parcel_id, raised_by, category, description)
  values (p_parcel, (select auth.uid()), p_category, trim(p_description))
  returning * into d;
  insert into public.parcel_events (parcel_id, event_type, actor_id, occurred_at, payload)
  values (p_parcel, 'dispute_opened', (select auth.uid()), now(),
          jsonb_build_object('dispute', d.id, 'category', p_category));
  return d;
end $$;

-- 2. Evidence uploads (private; path = <dispute id>/<uuid>.jpg).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('dispute-evidence', 'dispute-evidence', false, 5242880, array['image/jpeg', 'image/png'])
on conflict (id) do nothing;

create function private.can_see_dispute(p_dispute text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.disputes d
                 where d.id::text = p_dispute and private.can_act_on_parcel(d.parcel_id));
$$;
create policy dispute_evidence_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'dispute-evidence' and (select private.can_see_dispute((storage.foldername(name))[1])));
create policy dispute_evidence_read on storage.objects for select to authenticated using (
  bucket_id = 'dispute-evidence' and (select private.can_see_dispute((storage.foldername(name))[1])));

create function private.dispute_note_evidence_check() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.evidence_path is not null and not exists (
    select 1 from storage.objects where bucket_id = 'dispute-evidence' and name = new.evidence_path
      and (storage.foldername(name))[1] = new.dispute_id::text) then
    raise exception 'EVIDENCE_MISSING' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger dispute_notes_evidence_check before insert on public.dispute_notes
  for each row execute function private.dispute_note_evidence_check();

-- 3. Compensation: posted Dr COMPENSATION_EXPENSE / Cr SELLER_PAYABLE, paid in the next payout.
create table public.dispute_compensations (
  id           uuid primary key default gen_random_uuid(),
  dispute_id   uuid not null references public.disputes (id),
  seller_id    uuid not null references public.sellers (id),
  source       text not null check (source in ('DECISION', 'APPEAL')),
  amount_minor bigint not null check (amount_minor > 0),
  currency     char(3) not null,
  status       text not null check (status in ('PENDING_APPROVAL', 'POSTED')),
  proposed_by  uuid not null references public.profiles (id),
  approved_by  uuid references public.profiles (id),
  journal_id   bigint references public.journals (id),
  payout_id    uuid references public.payouts (id),
  created_at   timestamptz not null default now(),
  posted_at    timestamptz,
  unique (dispute_id, source),
  constraint posted_has_journal check ((status = 'POSTED') = (journal_id is not null))
);
alter table public.dispute_compensations enable row level security;
grant select on public.dispute_compensations to authenticated;
create policy dispute_compensations_read on public.dispute_compensations for select to authenticated using (
  seller_id in (select private.my_seller_ids())
  or (select private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[])));

create function private.compensation_cap(p_dispute uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select greatest(p.cod_amount_minor, p.declared_value_minor, p.delivery_fee_minor)
  from public.disputes d join public.parcels p on p.id = d.parcel_id where d.id = p_dispute;
$$;

create function private.post_compensation(p_comp uuid, p_approver uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.dispute_compensations;
  jid bigint;
begin
  select * into c from public.dispute_compensations where id = p_comp for update;
  if c.status = 'POSTED' then return; end if;
  jid := private.post_journal('dispute_compensation', c.currency, jsonb_build_array(
    jsonb_build_object('account', private.ledger_account('COMPENSATION_EXPENSE', c.currency), 'amount', c.amount_minor),
    jsonb_build_object('account', private.ledger_account('SELLER_PAYABLE', c.currency, p_seller => c.seller_id), 'amount', -c.amount_minor)),
    (select parcel_id from public.disputes where id = c.dispute_id), null, null, 'compensation:' || c.id::text);
  update public.dispute_compensations
  set status = 'POSTED', journal_id = jid, approved_by = p_approver, posted_at = now()
  where id = c.id;
end $$;

-- Creates the compensation; posts it now up to Rs 5,000, otherwise waits for a second person.
create function private.add_compensation(p_dispute uuid, p_source text, p_amount bigint) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  d public.disputes;
  p public.parcels;
  cur char(3);
  already bigint;
  cid uuid;
begin
  select * into d from public.disputes where id = p_dispute;
  select * into p from public.parcels where id = d.parcel_id;
  if p_amount is null or p_amount <= 0 then
    raise exception 'AMOUNT_REQUIRED' using errcode = 'check_violation';
  end if;
  select coalesce(sum(amount_minor), 0) into already from public.dispute_compensations where dispute_id = d.id;
  if already + p_amount > private.compensation_cap(d.id) then
    raise exception 'AMOUNT_OVER_CAP' using errcode = 'check_violation';
  end if;
  select c.currency into cur from public.countries c where c.code = p.country_code;
  insert into public.dispute_compensations (dispute_id, seller_id, source, amount_minor, currency, status, proposed_by)
  values (d.id, p.seller_id, p_source, p_amount, cur, 'PENDING_APPROVAL', me)
  returning id into cid;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'compensation_proposed', 'dispute_compensation', cid::text,
    jsonb_build_object('dispute', d.id, 'amount', p_amount, 'source', p_source));
  if p_amount <= 500000 then
    perform private.post_compensation(cid, me);
    return 'POSTED';
  end if;
  return 'PENDING_APPROVAL';
end $$;

-- Second person approves compensation above Rs 5,000.
create function public.approve_compensation(p_comp uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  c public.dispute_compensations;
begin
  if not private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[]) then
    raise exception 'ADMIN_OR_FINANCE_ONLY' using errcode = 'insufficient_privilege';
  end if;
  select * into c from public.dispute_compensations where id = p_comp;
  if not found then return 'not_found'; end if;
  if c.status = 'POSTED' then return 'posted'; end if;
  if c.proposed_by = me then return 'maker_checker'; end if;
  perform private.post_compensation(c.id, me);
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'compensation_approved', 'dispute_compensation', c.id::text, jsonb_build_object('amount', c.amount_minor));
  return 'ok';
end $$;

drop function public.resolve_dispute(uuid, public.dispute_outcome, text);
create function public.resolve_dispute(
  p_dispute uuid, p_outcome public.dispute_outcome, p_note text, p_amount_minor bigint default null
) returns public.disputes
language plpgsql security definer set search_path = '' as $$
declare
  d public.disputes%rowtype;
begin
  if not private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[]) then
    raise exception 'ADMIN_OR_FINANCE_ONLY' using errcode = 'insufficient_privilege';
  end if;
  update public.disputes
  set status = case when p_outcome = 'RAFTAAR_NOT_AT_FAULT' then 'REJECTED'::public.dispute_status
                    else 'RESOLVED'::public.dispute_status end,
      outcome = p_outcome, resolution_note = trim(p_note),
      resolved_by = (select auth.uid()), resolved_at = now()
  where id = p_dispute and status in ('OPEN', 'UNDER_REVIEW')
  returning * into d;
  if not found then raise exception 'DISPUTE_NOT_OPEN' using errcode = 'check_violation'; end if;
  if p_outcome in ('SELLER_COMPENSATED', 'PARTIAL') then
    perform private.add_compensation(d.id, 'DECISION', p_amount_minor);
  elsif p_amount_minor is not null then
    raise exception 'NO_AMOUNT_FOR_THIS_OUTCOME' using errcode = 'check_violation';
  end if;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values ((select auth.uid()), 'dispute_resolved', 'dispute', d.id::text,
          jsonb_build_object('outcome', p_outcome, 'note', d.resolution_note, 'amount', p_amount_minor));
  return d;
end $$;

-- Posted compensations not yet paid go into the next payout (same T-032 rules otherwise).
create or replace function private.make_seller_payout(p_seller uuid) returns public.payouts
language plpgsql security definer set search_path = '' as $$
declare
  s public.sellers%rowtype;
  cfg public.money_settings%rowtype;
  items bigint;
  comps bigint;
  cur char(3);
  p public.payouts%rowtype;
begin
  select * into s from public.sellers where id = p_seller for update;
  if s.id is null then raise exception 'SELLER_NOT_FOUND'; end if;
  if s.payout_hold_until is not null and s.payout_hold_until > now() then return null; end if;
  select * into cfg from public.money_settings where country_code = s.country_code;
  select c.currency into cur from public.countries c where c.code = s.country_code;
  select coalesce(sum(i.amount_minor), 0) into items from private.payable_items(p_seller) i;
  select coalesce(sum(c.amount_minor), 0) into comps from public.dispute_compensations c
  where c.seller_id = p_seller and c.status = 'POSTED' and c.payout_id is null and c.currency = cur;
  if items + comps <= 0 or items + comps < cfg.payout_min_minor then return null; end if;
  insert into public.payouts (seller_id, payout_account_id, currency, amount_minor, due_by)
  values (p_seller,
          (select a.id from public.seller_payout_accounts a where a.seller_id = p_seller and a.is_default limit 1),
          cur, items + comps, now() + make_interval(hours => cfg.payout_target_hours))
  returning * into p;
  insert into public.payout_items (payout_id, parcel_id, amount_minor)
  select p.id, i.parcel_id, i.amount_minor from private.payable_items(p_seller) i;
  update public.dispute_compensations set payout_id = p.id
  where seller_id = p_seller and status = 'POSTED' and payout_id is null and currency = cur;
  return p;
end $$;

-- A cancelled payout releases its compensations for the next one.
create function private.payouts_release_compensations() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'CANCELLED' and old.status is distinct from 'CANCELLED' then
    update public.dispute_compensations set payout_id = null where payout_id = new.id;
  end if;
  return new;
end $$;
create trigger payouts_release_compensations after update on public.payouts
  for each row execute function private.payouts_release_compensations();

-- 4. One appeal within 7 days; decided by someone other than the first resolver; final.
create table public.dispute_appeals (
  dispute_id   uuid primary key references public.disputes (id),
  reason       text not null check (char_length(btrim(reason)) between 10 and 2000),
  appealed_by  uuid not null references public.profiles (id),
  appealed_at  timestamptz not null default now(),
  status       text not null default 'OPEN' check (status in ('OPEN', 'UPHELD', 'CHANGED')),
  outcome      public.dispute_outcome,
  note         text,
  decided_by   uuid references public.profiles (id),
  decided_at   timestamptz,
  constraint decided_complete check (status = 'OPEN' or (outcome is not null and note is not null and decided_at is not null))
);
alter table public.dispute_appeals enable row level security;
grant select on public.dispute_appeals to authenticated;
create policy dispute_appeals_read on public.dispute_appeals for select to authenticated using (
  (select private.can_see_dispute(dispute_id::text)));

-- An open appeal holds the parcel's payout like an open complaint.
create or replace function private.parcel_has_open_dispute(p_parcel uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.disputes d
                 where d.parcel_id = p_parcel and (d.status in ('OPEN', 'UNDER_REVIEW')
                   or exists (select 1 from public.dispute_appeals a where a.dispute_id = d.id and a.status = 'OPEN')));
$$;

create function public.appeal_dispute(p_dispute uuid, p_reason text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  d public.disputes;
begin
  select * into d from public.disputes where id = p_dispute;
  if not found or not exists (
    select 1 from public.parcels p where p.id = d.parcel_id and p.seller_id in (select private.my_seller_ids())) then
    raise exception 'SELLER_ONLY' using errcode = 'insufficient_privilege';
  end if;
  if d.status not in ('RESOLVED', 'REJECTED') then return 'not_closed'; end if;
  if d.outcome = 'WITHDRAWN' then return 'withdrawn'; end if;
  if exists (select 1 from public.dispute_appeals where dispute_id = d.id) then return 'already'; end if;
  if d.resolved_at < now() - interval '7 days' then return 'too_late'; end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 10 then return 'reason'; end if;
  insert into public.dispute_appeals (dispute_id, reason, appealed_by) values (d.id, btrim(p_reason), me);
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'dispute_appealed', 'dispute', d.id::text, jsonb_build_object('ref', d.ref));
  return 'ok';
end $$;

create function public.decide_appeal(
  p_dispute uuid, p_outcome public.dispute_outcome, p_note text, p_amount_minor bigint default null
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  d public.disputes;
  a public.dispute_appeals;
begin
  if not private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[]) then
    raise exception 'ADMIN_OR_FINANCE_ONLY' using errcode = 'insufficient_privilege';
  end if;
  select * into d from public.disputes where id = p_dispute;
  select * into a from public.dispute_appeals where dispute_id = p_dispute for update;
  if not found then return 'no_appeal'; end if;
  if a.status <> 'OPEN' then return 'decided'; end if;
  if d.resolved_by = me then return 'same_person'; end if;
  if char_length(btrim(coalesce(p_note, ''))) < 5 then return 'note'; end if;
  if p_outcome = 'WITHDRAWN' then return 'outcome'; end if;
  if p_amount_minor is not null and p_outcome not in ('SELLER_COMPENSATED', 'PARTIAL') then return 'amount'; end if;
  if p_amount_minor is not null then
    perform private.add_compensation(d.id, 'APPEAL', p_amount_minor);
  end if;
  update public.dispute_appeals
  set status = case when p_outcome = d.outcome and p_amount_minor is null then 'UPHELD' else 'CHANGED' end,
      outcome = p_outcome, note = btrim(p_note), decided_by = me, decided_at = now()
  where dispute_id = d.id;
  update public.disputes
  set outcome = p_outcome,
      status = case when p_outcome = 'RAFTAAR_NOT_AT_FAULT' then 'REJECTED'::public.dispute_status
                    else 'RESOLVED'::public.dispute_status end
  where id = d.id;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'appeal_decided', 'dispute', d.id::text,
    jsonb_build_object('outcome', p_outcome, 'amount', p_amount_minor, 'note', btrim(p_note)));
  return 'ok';
end $$;

-- 5. Evidence pack: everything the system knows about the parcel, for the reviewer.
create function public.dispute_evidence_pack(p_dispute uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  d public.disputes;
  p public.parcels;
begin
  if not private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[]) then
    raise exception 'ADMIN_OR_FINANCE_ONLY' using errcode = 'insufficient_privilege';
  end if;
  select * into d from public.disputes where id = p_dispute;
  if not found then return null; end if;
  select * into p from public.parcels where id = d.parcel_id;
  return jsonb_build_object(
    'dispute', jsonb_build_object('ref', d.ref, 'category', d.category, 'description', d.description,
      'status', d.status, 'outcome', d.outcome, 'resolution_note', d.resolution_note,
      'opened_at', d.created_at, 'resolved_at', d.resolved_at),
    'parcel', jsonb_build_object('awb', p.awb, 'state', p.state, 'service', p.service,
      'cod_minor', p.cod_amount_minor, 'declared_minor', p.declared_value_minor, 'fee_minor', p.delivery_fee_minor,
      'weight_g', p.weight_grams, 'receiver', p.receiver_name, 'booked_at', p.created_at,
      'cap_minor', private.compensation_cap(d.id)),
    'proof', jsonb_build_object('method', p.pod_method, 'photo', p.pod_photo_path, 'receiver', p.pod_receiver_name,
      'lat', p.pod_lat, 'lng', p.pod_lng, 'accuracy_m', p.pod_accuracy_m, 'delivered_at', p.delivered_at),
    'events', coalesce((select jsonb_agg(jsonb_build_object('at', e.occurred_at, 'type', e.event_type,
        'payload', e.payload) order by e.occurred_at) from public.parcel_events e where e.parcel_id = p.id), '[]'::jsonb),
    'notes', coalesce((select jsonb_agg(jsonb_build_object('at', n.created_at, 'note', n.note,
        'evidence', n.evidence_path, 'by_seller', exists (select 1 from public.role_assignments ra
          where ra.profile_id = n.author_id and ra.seller_id = p.seller_id)) order by n.created_at)
        from public.dispute_notes n where n.dispute_id = d.id), '[]'::jsonb),
    'compensations', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'source', c.source,
        'amount_minor', c.amount_minor, 'status', c.status, 'paid_in', c.payout_id,
        'proposed_by_me', c.proposed_by = (select auth.uid())) order by c.created_at)
        from public.dispute_compensations c where c.dispute_id = d.id), '[]'::jsonb),
    'appeal', (select jsonb_build_object('reason', a.reason, 'at', a.appealed_at, 'status', a.status,
        'outcome', a.outcome, 'note', a.note) from public.dispute_appeals a where a.dispute_id = d.id),
    'first_resolver_is_me', d.resolved_by = (select auth.uid())
  );
end $$;

revoke all on function private.parcel_closed_at(uuid), private.compensation_cap(uuid),
  private.post_compensation(uuid, uuid), private.add_compensation(uuid, text, bigint),
  private.dispute_note_evidence_check(), private.payouts_release_compensations() from public, anon, authenticated;
revoke all on function private.can_see_dispute(text) from public, anon;
grant execute on function private.can_see_dispute(text) to authenticated;
revoke all on function public.resolve_dispute(uuid, public.dispute_outcome, text, bigint),
  public.approve_compensation(uuid), public.appeal_dispute(uuid, text),
  public.decide_appeal(uuid, public.dispute_outcome, text, bigint), public.dispute_evidence_pack(uuid) from public, anon;
grant execute on function public.resolve_dispute(uuid, public.dispute_outcome, text, bigint),
  public.approve_compensation(uuid), public.appeal_dispute(uuid, text),
  public.decide_appeal(uuid, public.dispute_outcome, text, bigint), public.dispute_evidence_pack(uuid) to authenticated;
