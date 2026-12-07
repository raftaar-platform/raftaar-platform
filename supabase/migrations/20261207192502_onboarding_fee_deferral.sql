-- T-143 step 4 (ADR 0016 decision 4, IFRS 15): an outlet partner's onboarding fee (Rs 50,000 or
-- Rs 25,000, ADR 0015) is a contract liability on receipt and becomes income over 12 months.
--   Received:         Dr COMPANY_BANK     Cr DEFERRED_INCOME
--   Each month (1/12): Dr DEFERRED_INCOME  Cr PARTNER_FEE_INCOME
-- Parts follow packages/domain onboardingFeeSchedule: 11 equal parts, the last takes the remainder.
-- Month 1 is the month of receipt; a month is released once it has ended (job on the 1st).

create table public.partner_onboarding_fees (
  id              uuid primary key default gen_random_uuid(),
  node_id         uuid not null unique references public.nodes (id),
  amount_minor    bigint not null check (amount_minor in (5000000, 2500000)),
  currency        char(3) not null,
  received_on     date not null,
  bank_reference  text not null unique check (bank_reference ~ '^[A-Z0-9-]{4,60}$'),
  received_by     uuid not null references public.profiles (id),
  journal_id      bigint not null references public.journals (id),
  created_at      timestamptz not null default now()
);
alter table public.partner_onboarding_fees enable row level security;
create policy partner_onboarding_fees_read on public.partner_onboarding_fees for select to authenticated using (
  (select private.can_work_node(node_id)) or (select private.has_any_role(array['finance', 'admin', 'super_admin']::public.app_role[])));
create trigger partner_onboarding_fees_append_only before update or delete on public.partner_onboarding_fees
  for each row execute function private.forbid_update_delete();

create table public.onboarding_fee_releases (
  fee_id        uuid not null references public.partner_onboarding_fees (id),
  month_no      smallint not null check (month_no between 1 and 12),
  period_month  date not null check (extract(day from period_month) = 1),
  amount_minor  bigint not null check (amount_minor > 0),
  journal_id    bigint not null references public.journals (id),
  created_at    timestamptz not null default now(),
  primary key (fee_id, month_no)
);
alter table public.onboarding_fee_releases enable row level security;
create policy onboarding_fee_releases_read on public.onboarding_fee_releases for select to authenticated using (
  (select private.has_any_role(array['finance', 'admin', 'super_admin']::public.app_role[])));

-- Finance records the fee with its bank reference (repeat safe, one fee per outlet).
create function public.record_onboarding_fee(p_node uuid, p_amount_minor bigint, p_bank_reference text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_finance();
  ref text := upper(btrim(coalesce(p_bank_reference, '')));
  cur char(3);
  jid bigint;
  f public.partner_onboarding_fees;
begin
  if ref !~ '^[A-Z0-9-]{4,60}$' then
    raise exception 'PROOF_REQUIRED' using errcode = 'check_violation';
  end if;
  select * into f from public.partner_onboarding_fees where node_id = p_node or bank_reference = ref limit 1;
  if found then
    if f.node_id = p_node and f.bank_reference = ref and f.amount_minor = p_amount_minor then
      return to_jsonb(f) || jsonb_build_object('repeat', true);
    end if;
    raise exception 'FEE_ALREADY_RECORDED' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.nodes where id = p_node and type = 'franchise_outlet') or not private.is_partner_node(p_node) then
    raise exception 'NOT_A_PARTNER_OUTLET' using errcode = 'check_violation';
  end if;
  if p_amount_minor is null or p_amount_minor not in (5000000, 2500000) then
    raise exception 'FEE_MUST_BE_50000_OR_25000' using errcode = 'check_violation';
  end if;
  cur := private.node_currency(p_node);
  jid := private.post_journal('onboarding_fee', cur, jsonb_build_array(
    jsonb_build_object('account', private.ledger_account('COMPANY_BANK', cur), 'amount', p_amount_minor),
    jsonb_build_object('account', private.ledger_account('DEFERRED_INCOME', cur), 'amount', -p_amount_minor)),
    null, ref, null, 'onboarding_fee:' || ref);
  insert into public.partner_onboarding_fees (node_id, amount_minor, currency, received_on, bank_reference, received_by, journal_id)
  values (p_node, p_amount_minor, cur, private.pk_now()::date, ref, me, jid) returning * into f;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'onboarding_fee_received', 'node', p_node::text, jsonb_build_object('amount', p_amount_minor, 'ref', ref));
  return to_jsonb(f) || jsonb_build_object('repeat', false);
end $$;

-- Releases every ended month not yet released, for every fee. Safe to run any number of times;
-- a missed month is caught up on the next run.
create function private.release_onboarding_fees(p_as_of date default null) returns int
language plpgsql security definer set search_path = '' as $$
declare
  as_of date := coalesce(p_as_of, private.pk_now()::date);
  f public.partner_onboarding_fees;
  i int;
  m date;
  part bigint;
  amt bigint;
  jid bigint;
  n int := 0;
begin
  for f in select * from public.partner_onboarding_fees loop
    part := f.amount_minor / 12;
    for i in 1..12 loop
      m := (date_trunc('month', f.received_on) + (i - 1) * interval '1 month')::date;
      exit when m >= date_trunc('month', as_of)::date;
      continue when exists (select 1 from public.onboarding_fee_releases r where r.fee_id = f.id and r.month_no = i);
      amt := case when i = 12 then f.amount_minor - part * 11 else part end;
      jid := private.post_journal('onboarding_fee_release', f.currency, jsonb_build_array(
        jsonb_build_object('account', private.ledger_account('DEFERRED_INCOME', f.currency), 'amount', amt),
        jsonb_build_object('account', private.ledger_account('PARTNER_FEE_INCOME', f.currency), 'amount', -amt)),
        null, f.id::text, 'month ' || i || ' of 12', 'onboarding_fee_release:' || f.id::text || ':' || i);
      insert into public.onboarding_fee_releases (fee_id, month_no, period_month, amount_minor, journal_id)
      values (f.id, i, m, amt, jid);
      n := n + 1;
    end loop;
  end loop;
  return n;
end $$;

revoke all on function private.release_onboarding_fees(date) from public, anon, authenticated;
revoke all on function public.record_onboarding_fee(uuid, bigint, text) from public, anon;
grant execute on function public.record_onboarding_fee(uuid, bigint, text) to authenticated;

-- 1st of every month, 00:20 UTC (05:20 Pakistan): release the month that just ended.
select cron.schedule('onboarding-fee-release', '20 0 1 * *', 'select private.release_onboarding_fees()');
