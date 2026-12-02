-- T-110: complaints (disputes) for sellers and the admin queue.
-- Adds a reference sellers can quote (RXC-000001) and the "under review" step, which had no
-- function. Opening, notes and resolving keep their T-024 functions and rules (payout hold BR-09).

alter table public.disputes add column dispute_no bigint generated always as identity;
alter table public.disputes add column ref text generated always as ('RXC-' || lpad(dispute_no::text, 6, '0')) stored;
create unique index disputes_ref_key on public.disputes (ref);

-- Admin or finance (2FA) takes an open complaint into review and owns it.
create function public.review_dispute(p_dispute uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  d public.disputes;
begin
  if not private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[]) then
    raise exception 'ADMIN_OR_FINANCE_ONLY' using errcode = 'insufficient_privilege';
  end if;
  update public.disputes set status = 'UNDER_REVIEW', assigned_to = (select auth.uid())
  where id = p_dispute and status = 'OPEN'
  returning * into d;
  if not found then
    raise exception 'DISPUTE_NOT_OPEN' using errcode = 'check_violation';
  end if;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values ((select auth.uid()), 'dispute_under_review', 'dispute', d.id::text, jsonb_build_object('ref', d.ref));
end $$;

revoke all on function public.review_dispute(uuid) from public, anon;
grant execute on function public.review_dispute(uuid) to authenticated;
