-- T-074 (ADR 0038, research rule 4): paying a flagged referral reward needs two finance people
-- (maker-checker, like payouts). The first approval is recorded and the reward keeps waiting;
-- a different finance person pays it. Blocking stays a one-person action (stopping a payment
-- is always safe). Applies to seller and rider referrals.

alter table public.seller_referrals
  add column first_approved_by uuid references public.profiles (id),
  add column first_approved_at timestamptz,
  add column first_note text check (first_note is null or length(first_note) <= 300);
alter table public.rider_referrals
  add column first_approved_by uuid references public.profiles (id),
  add column first_approved_at timestamptz,
  add column first_note text check (first_note is null or length(first_note) <= 300);

-- Returns: ok (paid or blocked) · first_approval (waiting for a second person) · same_person ·
-- note · not_held · not_found.
create or replace function public.decide_referral(p_referred uuid, p_approve boolean, p_note text) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_finance(); r public.seller_referrals;
begin
  select * into r from public.seller_referrals where referred_seller_id = p_referred for update;
  if not found then return 'not_found'; end if;
  if r.status <> 'HELD' then return 'not_held'; end if;
  if p_note is null or length(btrim(p_note)) < 5 then return 'note'; end if;
  if p_approve and r.first_approved_by is null then
    update public.seller_referrals set first_approved_by = me, first_approved_at = now(), first_note = btrim(p_note)
    where referred_seller_id = p_referred;
    insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
    values (me, 'referral.first_approval', 'seller', p_referred::text, jsonb_build_object('note', btrim(p_note)));
    return 'first_approval';
  end if;
  if p_approve and r.first_approved_by = me then return 'same_person'; end if;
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
          jsonb_build_object('note', btrim(p_note), 'first_approved_by', r.first_approved_by));
  return 'ok';
end $$;

create or replace function public.decide_rider_referral(p_referred uuid, p_approve boolean, p_note text) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_finance(); r public.rider_referrals;
begin
  select * into r from public.rider_referrals where referred_rider_id = p_referred for update;
  if not found then return 'not_found'; end if;
  if r.status <> 'HELD' then return 'not_held'; end if;
  if p_note is null or length(btrim(p_note)) < 5 then return 'note'; end if;
  if p_approve and r.first_approved_by is null then
    update public.rider_referrals set first_approved_by = me, first_approved_at = now(), first_note = btrim(p_note)
    where referred_rider_id = p_referred;
    insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
    values (me, 'rider_referral.first_approval', 'rider', p_referred::text, jsonb_build_object('note', btrim(p_note)));
    return 'first_approval';
  end if;
  if p_approve and r.first_approved_by = me then return 'same_person'; end if;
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
          jsonb_build_object('note', btrim(p_note), 'first_approved_by', r.first_approved_by));
  return 'ok';
end $$;
