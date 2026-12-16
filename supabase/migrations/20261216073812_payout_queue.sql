-- T-140 (FL-20): T+1 seller payout queue at 06:00 Pakistan time, payout slip photos,
-- seller view of slip and source account. Payout rules are unchanged (T-032, founder approval
-- 30 Nov 2026): drafts only; approval and payment stay maker-checker with proof.

-- 1. One payout maker used by finance and by the morning queue.
create function private.make_seller_payout(p_seller uuid) returns public.payouts
language plpgsql security definer set search_path = '' as $$
declare
  s public.sellers%rowtype;
  cfg public.money_settings%rowtype;
  total bigint;
  cur char(3);
  p public.payouts%rowtype;
begin
  select * into s from public.sellers where id = p_seller for update;
  if s.id is null then raise exception 'SELLER_NOT_FOUND'; end if;
  if s.payout_hold_until is not null and s.payout_hold_until > now() then return null; end if;
  select * into cfg from public.money_settings where country_code = s.country_code;
  select c.currency into cur from public.countries c where c.code = s.country_code;
  select coalesce(sum(i.amount_minor), 0) into total from private.payable_items(p_seller) i;
  if total <= 0 or total < cfg.payout_min_minor then return null; end if;
  insert into public.payouts (seller_id, payout_account_id, currency, amount_minor, due_by)
  values (p_seller,
          (select a.id from public.seller_payout_accounts a where a.seller_id = p_seller and a.is_default limit 1),
          cur, total, now() + make_interval(hours => cfg.payout_target_hours))
  returning * into p;
  insert into public.payout_items (payout_id, parcel_id, amount_minor)
  select p.id, i.parcel_id, i.amount_minor from private.payable_items(p_seller) i;
  return p;
end $$;

create or replace function public.create_seller_payout(p_seller uuid) returns public.payouts
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_any_role(array['finance', 'super_admin']::public.app_role[]) then
    raise exception 'NOT_FINANCE' using errcode = 'insufficient_privilege';
  end if;
  return private.make_seller_payout(p_seller);
end $$;

-- 2. The morning queue: a draft for every active seller with money due and no open payout.
create function private.run_payout_queue() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  sid uuid;
  p public.payouts;
  n integer := 0;
begin
  for sid in
    select s.id from public.sellers s
    where s.status = 'active'
      and not exists (select 1 from public.payouts x where x.seller_id = s.id and x.status in ('DRAFT', 'APPROVED'))
    order by s.id
  loop
    p := private.make_seller_payout(sid);
    if p.id is not null then n := n + 1; end if;
  end loop;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (null, 'payout_queue_run', 'payout', 'queue', jsonb_build_object('drafts', n, 'pk_date', private.pk_now()::date));
  return n;
end $$;

-- 06:00 Pakistan time = 01:00 UTC.
select cron.schedule('payout-queue', '0 1 * * *', 'select private.run_payout_queue()');

-- 3. Payout slip photos (private; path = <payout id>/<uuid>.jpg).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payout-slips', 'payout-slips', false, 5242880, array['image/jpeg', 'image/png'])
on conflict (id) do nothing;

create policy payout_slips_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'payout-slips' and (select private.has_any_role(array['finance', 'super_admin']::public.app_role[]))
);
create policy payout_slips_read on storage.objects for select to authenticated using (
  bucket_id = 'payout-slips' and (
    (select private.has_any_role(array['finance', 'super_admin', 'admin']::public.app_role[]))
    or exists (
      select 1 from public.payouts p
      where p.slip_path = name and p.seller_id in (select private.my_seller_ids())))
);

-- A paid payout's slip must be an uploaded file.
create function private.payout_slip_check() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'PAID' and old.status is distinct from 'PAID' and not exists (
    select 1 from storage.objects where bucket_id = 'payout-slips' and name = new.slip_path) then
    raise exception 'SLIP_PHOTO_MISSING' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger payouts_slip_check before update on public.payouts
  for each row execute function private.payout_slip_check();

-- 4. Tell the seller when money is sent.
create function private.payouts_notify_paid() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'PAID' and old.status is distinct from 'PAID' then
    insert into public.notifications (channel, recipient_id, recipient_email, template, locale, payload, dedupe_key)
    select distinct on (pr.id) 'EMAIL'::public.notify_channel, pr.id, pr.email, 'payout_paid',
      coalesce(pr.preferred_locale, 'ur'),
      jsonb_build_object('amount', 'Rs ' || to_char(new.amount_minor / 100, 'FM999,999,999,990'),
        'txn', new.bank_transaction_id, 'from', '••' || new.source_account_last4),
      'payout_paid:' || new.id::text || ':' || pr.id::text
    from public.role_assignments ra join public.profiles pr on pr.id = ra.profile_id
    where ra.seller_id = new.seller_id and ra.role = 'seller_owner' and ra.revoked_at is null and pr.email is not null
    on conflict (dedupe_key) do nothing;
  end if;
  return new;
end $$;
create trigger payouts_notify_paid after update on public.payouts
  for each row execute function private.payouts_notify_paid();

insert into public.email_templates (template, locale, subject, body) values
('payout_paid', 'en', 'Raftaar Express: payout of {{amount}} sent',
 E'Assalam-o-Alaikum,\n\nWe have sent your COD payout of {{amount}}. Bank transaction: {{txn}}. Sent from Raftaar Express account ending {{from}}.\n\nYou can see the payment slip in your seller account under COD and payouts: https://raftaarexpress.pk/seller/payouts\n\n—\nRaftaar Express · https://raftaarexpress.pk\nThis is an automated message; please do not reply.'),
('payout_paid', 'ur', 'Raftaar Express: {{amount}} کی ادائیگی بھیج دی گئی',
 E'السلام علیکم،\n\nآپ کی COD ادائیگی {{amount}} بھیج دی گئی ہے۔ بینک ٹرانزیکشن: {{txn}}۔ رفتار ایکسپریس کے اکاؤنٹ {{from}} سے بھیجی گئی۔\n\nادائیگی کی سلپ اپنے سیلر اکاؤنٹ میں COD اور ادائیگیاں میں دیکھیں: https://raftaarexpress.pk/seller/payouts\n\n—\nرفتار ایکسپریس · Raftaar Express\nhttps://raftaarexpress.pk\nیہ خودکار ای میل ہے، اس کا جواب نہ دیں۔ This is an automated message from Raftaar Express; please do not reply.')
on conflict (template, locale) do nothing;

-- 5. Finance queue: drafts to approve and approved payouts to pay, with the payee account.
create function public.finance_payout_queue() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_any_role(array['finance', 'super_admin']::public.app_role[]) then
    raise exception 'FINANCE_ONLY' using errcode = 'insufficient_privilege';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', p.id, 'seller', s.business_name, 'amount_minor', p.amount_minor, 'status', p.status,
      'due_by', p.due_by, 'overdue', p.due_by < now(), 'items', (select count(*) from public.payout_items i where i.payout_id = p.id),
      'account', case when a.id is null then null else jsonb_build_object(
        'method', a.method, 'title', a.account_title, 'bank', a.bank_name, 'last4', a.account_last4,
        'verified', a.verified_at is not null) end,
      'approved_by_me', p.approved_by = (select auth.uid())) order by p.due_by)
    from public.payouts p
    join public.sellers s on s.id = p.seller_id
    left join public.seller_payout_accounts a on a.id = p.payout_account_id
    where p.status in ('DRAFT', 'APPROVED')), '[]'::jsonb);
end $$;

-- 6. Seller: own payouts with transaction, source account and slip.
create function public.my_payouts() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id, 'amount_minor', p.amount_minor, 'status', p.status, 'due_by', p.due_by,
    'paid_at', p.paid_at, 'txn', p.bank_transaction_id, 'from_last4', p.source_account_last4,
    'slip_path', p.slip_path, 'to_last4', a.account_last4) order by p.created_at desc), '[]'::jsonb)
  from public.payouts p
  left join public.seller_payout_accounts a on a.id = p.payout_account_id
  where p.seller_id in (select private.my_seller_ids()) and p.status <> 'CANCELLED';
$$;

revoke all on function private.make_seller_payout(uuid), private.run_payout_queue(),
  private.payout_slip_check(), private.payouts_notify_paid() from public, anon, authenticated;
revoke all on function public.finance_payout_queue(), public.my_payouts() from public, anon;
grant execute on function public.finance_payout_queue(), public.my_payouts() to authenticated;
