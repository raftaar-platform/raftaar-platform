-- T-052 (FL-02): seller sign-up, KYC upload to a private bucket, admin review queue, risk tier.
-- No seller books a parcel until an admin approves the KYC. Every decision is audited with
-- the admin's id. Identity numbers are never stored in full: last 4 plus an HMAC with a
-- server-side pepper kept in Vault. Payout account numbers live in Vault.

create type public.kyc_status as enum ('draft', 'submitted', 'changes_requested', 'approved', 'rejected');
create type public.seller_doc_kind as enum ('cnic_front', 'cnic_back', 'business_proof');

alter table public.sellers
  add column phone            text check (phone ~ '^\+92[0-9]{10}$'),
  add column pickup_address   text check (length(trim(pickup_address)) between 10 and 300),
  add column kyc_status       public.kyc_status not null default 'draft',
  add column kyc_submitted_at timestamptz,
  add column kyc_reviewed_at  timestamptz,
  add column kyc_reviewed_by  uuid references public.profiles (id),
  add column kyc_note         text check (length(kyc_note) <= 1000),
  add column kyc_flags        text[] not null default '{}',
  add column risk_tier        char(1) check (risk_tier in ('A', 'B', 'C'));

-- Sellers already active before KYC existed keep working.
update public.sellers set kyc_status = 'approved' where status = 'active';

create index sellers_kyc_queue_idx on public.sellers (kyc_submitted_at) where kyc_status = 'submitted';
create index sellers_phone_idx on public.sellers (phone);

-- Risk tiers decide the COD limit per parcel (enforced by booking, T-054).
-- PROPOSED values: activation of these numbers needs the founder's approval (ADR 0009).
create table public.seller_risk_tiers (
  tier            char(1) primary key check (tier in ('A', 'B', 'C')),
  cod_limit_minor bigint not null check (cod_limit_minor >= 0),
  description     text not null,
  updated_at      timestamptz not null default now()
);
insert into public.seller_risk_tiers (tier, cod_limit_minor, description) values
  ('A', 5000000, 'Established seller with a clean record'),
  ('B', 2500000, 'Standard seller'),
  ('C', 1000000, 'New seller or higher risk');
alter table public.seller_risk_tiers enable row level security;
grant select on public.seller_risk_tiers to authenticated;
create policy risk_tiers_read on public.seller_risk_tiers for select to authenticated using (true);

create table public.seller_documents (
  id          uuid primary key default gen_random_uuid(),
  seller_id   uuid not null references public.sellers (id) on delete cascade,
  kind        public.seller_doc_kind not null,
  file_path   text not null check (file_path ~ '^[0-9a-f-]{36}/[a-z_]+/[A-Za-z0-9._-]{1,120}$'),
  uploaded_by uuid not null references public.profiles (id),
  created_at  timestamptz not null default now(),
  unique (seller_id, kind)
);
alter table public.seller_documents enable row level security;
grant select on public.seller_documents to authenticated;
create policy seller_documents_read on public.seller_documents for select to authenticated using (
  seller_id in (select private.my_seller_ids()) or (select private.is_admin())
);

-- Private bucket: owners upload into <seller id>/...; only that seller and admins can read.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('seller-kyc', 'seller-kyc', false, 5242880, array['image/jpeg', 'image/png', 'application/pdf'])
on conflict (id) do nothing;

create function private.my_owned_seller_ids() returns setof text
language sql stable security definer set search_path = '' as $$
  select ra.seller_id::text from public.role_assignments ra
  where ra.profile_id = (select auth.uid()) and ra.revoked_at is null
    and ra.role = 'seller_owner' and ra.seller_id is not null;
$$;
revoke all on function private.my_owned_seller_ids() from public, anon;
grant execute on function private.my_owned_seller_ids() to authenticated;

create policy seller_kyc_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'seller-kyc' and (storage.foldername(name))[1] in (select private.my_owned_seller_ids())
);
create policy seller_kyc_read on storage.objects for select to authenticated using (
  bucket_id = 'seller-kyc' and (
    (storage.foldername(name))[1] in (select private.my_owned_seller_ids())
    or (select private.is_admin())
  )
);

-- Pepper for identity-number hashes: random, created once, never in a file.
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'kyc_pepper') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'kyc_pepper',
      'HMAC pepper for identity numbers (T-052)');
  end if;
end $$;

create function private.identity_hash(p_kind text, p_number text) returns text
language sql stable security definer set search_path = '' as $$
  select encode(extensions.hmac(p_kind || ':' || p_number,
    (select decrypted_secret from vault.decrypted_secrets where name = 'kyc_pepper'), 'sha256'), 'hex');
$$;
revoke all on function private.identity_hash(text, text) from public, anon, authenticated;

-- The caller's own seller, as owner (one seller per owner for now).
create function private.owned_seller() returns public.sellers
language sql stable security definer set search_path = '' as $$
  select s.* from public.sellers s
  join public.role_assignments ra on ra.seller_id = s.id
  where ra.profile_id = (select auth.uid()) and ra.role = 'seller_owner' and ra.revoked_at is null
  order by s.created_at limit 1;
$$;
revoke all on function private.owned_seller() from public, anon, authenticated;

create function private.require_editable(s public.sellers) returns void
language plpgsql stable set search_path = '' as $$
begin
  if s.id is null then
    raise exception 'NO_SELLER: save the shop profile first' using errcode = 'no_data_found';
  end if;
  if s.kyc_status not in ('draft', 'changes_requested') then
    raise exception 'KYC_LOCKED: details cannot change while %', s.kyc_status using errcode = 'check_violation';
  end if;
end $$;
revoke all on function private.require_editable(public.sellers) from public, anon, authenticated;

-- Booking gate (FL-02 done-when): used by the booking RPC (T-054).
create function private.seller_can_book(p_seller uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.sellers
                 where id = p_seller and status = 'active' and kyc_status = 'approved');
$$;
revoke all on function private.seller_can_book(uuid) from public, anon, authenticated;

-- 1. Shop profile: creates the seller (pending, draft) and makes the caller its owner.
create function public.save_seller_profile(
  p_business_name text, p_city uuid, p_pickup_address text, p_phone text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  s public.sellers;
  flags text[] := '{}';
begin
  if me is null then raise exception 'NOT_SIGNED_IN' using errcode = 'insufficient_privilege'; end if;
  if p_phone !~ '^\+92[0-9]{10}$' then raise exception 'BAD_PHONE' using errcode = 'check_violation'; end if;
  if not exists (select 1 from public.cities where id = p_city) then
    raise exception 'BAD_CITY' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.sellers x where x.phone = p_phone and x.kyc_status = 'rejected') then
    flags := array['matches_rejected_phone'];
  end if;
  s := private.owned_seller();
  if s.id is null then
    insert into public.sellers (business_name, pickup_city_id, pickup_address, phone, status, kyc_status, kyc_flags)
    values (trim(p_business_name), p_city, trim(p_pickup_address), p_phone, 'pending', 'draft', flags)
    returning * into s;
    insert into public.role_assignments (profile_id, role, seller_id, granted_by)
    values (me, 'seller_owner', s.id, me);
  else
    perform private.require_editable(s);
    update public.sellers set business_name = trim(p_business_name), pickup_city_id = p_city,
      pickup_address = trim(p_pickup_address), phone = p_phone,
      kyc_flags = (select array(select distinct unnest(kyc_flags || flags)))
    where id = s.id;
  end if;
  return s.id;
end $$;

-- 2. CNIC: 13 digits; stored as last 4 + HMAC. A CNIC already on another account is blocked.
create function public.submit_seller_cnic(p_cnic text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  s public.sellers := private.owned_seller();
  digits text := regexp_replace(coalesce(p_cnic, ''), '[^0-9]', '', 'g');
  h text;
begin
  perform private.require_editable(s);
  if length(digits) <> 13 then raise exception 'BAD_CNIC' using errcode = 'check_violation'; end if;
  h := private.identity_hash('cnic', digits);
  if exists (select 1 from public.identity_documents where kind = 'cnic' and number_hash = h and profile_id <> me) then
    update public.sellers set kyc_flags = (select array(select distinct unnest(kyc_flags || array['duplicate_cnic'])))
    where id = s.id;
    insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
    values (me, 'kyc_duplicate_cnic', 'seller', s.id::text, jsonb_build_object('last4', right(digits, 4)));
    raise exception 'DUPLICATE_CNIC: this CNIC is already registered; our team will review'
      using errcode = 'unique_violation';
  end if;
  if exists (select 1 from public.identity_documents d join public.role_assignments ra on ra.profile_id = d.profile_id
             join public.sellers x on x.id = ra.seller_id
             where d.kind = 'cnic' and d.number_hash = h and x.kyc_status = 'rejected') then
    update public.sellers set kyc_flags = (select array(select distinct unnest(kyc_flags || array['matches_rejected_cnic'])))
    where id = s.id;
  end if;
  delete from public.identity_documents where profile_id = me and kind = 'cnic' and verified_at is null;
  insert into public.identity_documents (profile_id, kind, number_last4, number_hash)
  values (me, 'cnic', right(digits, 4), h)
  on conflict (kind, number_hash) do nothing;
end $$;

-- 3. Document file already uploaded to the private bucket under <seller id>/<kind>/...
create function public.add_seller_document(p_kind public.seller_doc_kind, p_file_path text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.sellers := private.owned_seller();
begin
  perform private.require_editable(s);
  if split_part(p_file_path, '/', 1) <> s.id::text or split_part(p_file_path, '/', 2) <> p_kind::text then
    raise exception 'BAD_PATH' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from storage.objects where bucket_id = 'seller-kyc' and name = p_file_path) then
    raise exception 'FILE_NOT_UPLOADED' using errcode = 'no_data_found';
  end if;
  insert into public.seller_documents (seller_id, kind, file_path, uploaded_by)
  values (s.id, p_kind, p_file_path, (select auth.uid()))
  on conflict (seller_id, kind) do update set file_path = excluded.file_path,
    uploaded_by = excluded.uploaded_by, created_at = now();
end $$;

-- 4. Payout account. After approval a change pauses payouts until an admin re-approves (FL-02).
create function public.set_seller_payout_account(
  p_method public.payout_method, p_title text, p_bank text, p_number text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  s public.sellers := private.owned_seller();
  num text := upper(regexp_replace(coalesce(p_number, ''), '[^0-9A-Za-z]', '', 'g'));
  secret uuid;
begin
  if s.id is null then raise exception 'NO_SELLER' using errcode = 'no_data_found'; end if;
  if s.kyc_status in ('submitted', 'rejected') then
    raise exception 'KYC_LOCKED' using errcode = 'check_violation';
  end if;
  if length(trim(coalesce(p_title, ''))) < 3 then raise exception 'BAD_TITLE' using errcode = 'check_violation'; end if;
  if p_method in ('bank_transfer', 'raast') and num !~ '^PK[0-9]{2}[A-Z]{4}[0-9]{16}$' then
    raise exception 'BAD_IBAN' using errcode = 'check_violation';
  end if;
  if p_method in ('jazzcash', 'easypaisa') then
    num := regexp_replace(num, '^(92|0)', '');
    if num !~ '^3[0-9]{9}$' then raise exception 'BAD_WALLET' using errcode = 'check_violation'; end if;
    num := '0' || num;
  end if;
  secret := vault.create_secret(num, 'payout:' || s.id::text || ':' || gen_random_uuid()::text,
    'Seller payout account (T-052)');
  update public.seller_payout_accounts set is_default = false where seller_id = s.id and is_default;
  insert into public.seller_payout_accounts (seller_id, method, account_title, bank_name, account_last4,
    vault_secret_id, is_default)
  values (s.id, p_method, trim(p_title), nullif(trim(coalesce(p_bank, '')), ''), right(num, 4), secret, true);
  if s.kyc_status = 'approved' then
    update public.sellers set payout_hold_until = 'infinity',
      kyc_flags = (select array(select distinct unnest(kyc_flags || array['payout_changed'])))
    where id = s.id;
    insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
    values (me, 'payout_account_changed', 'seller', s.id::text,
      jsonb_build_object('method', p_method, 'last4', right(num, 4)));
  end if;
end $$;

-- 5. Submit for review once everything is there.
create function public.submit_seller_kyc() returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.sellers := private.owned_seller();
  missing text[] := '{}';
begin
  perform private.require_editable(s);
  if s.phone is null or s.pickup_address is null or s.pickup_city_id is null then missing := missing || 'profile'; end if;
  if not exists (select 1 from public.identity_documents where profile_id = (select auth.uid()) and kind = 'cnic') then
    missing := missing || 'cnic';
  end if;
  if not exists (select 1 from public.seller_documents where seller_id = s.id and kind = 'cnic_front') then
    missing := missing || 'cnic_front';
  end if;
  if not exists (select 1 from public.seller_documents where seller_id = s.id and kind = 'cnic_back') then
    missing := missing || 'cnic_back';
  end if;
  if not exists (select 1 from public.seller_payout_accounts where seller_id = s.id and is_default) then
    missing := missing || 'payout';
  end if;
  if array_length(missing, 1) > 0 then
    raise exception 'KYC_INCOMPLETE: %', array_to_string(missing, ',') using errcode = 'check_violation';
  end if;
  update public.sellers set kyc_status = 'submitted', kyc_submitted_at = now() where id = s.id;
end $$;

-- 6. Admin decision. approve needs a tier; changes and reject need a reason.
create function public.review_seller_kyc(p_seller uuid, p_decision text, p_tier char(1) default null,
  p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  s public.sellers;
  owner public.profiles;
  tmpl text;
begin
  if not (select private.is_admin()) then
    raise exception 'ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  select * into s from public.sellers where id = p_seller for update;
  if s.id is null then raise exception 'NO_SELLER' using errcode = 'no_data_found'; end if;
  if s.kyc_status <> 'submitted' then
    raise exception 'NOT_IN_REVIEW: %', s.kyc_status using errcode = 'check_violation';
  end if;
  if p_decision = 'approve' then
    if p_tier is null or p_tier not in ('A', 'B', 'C') then
      raise exception 'TIER_REQUIRED' using errcode = 'check_violation';
    end if;
    update public.sellers set status = 'active', kyc_status = 'approved', risk_tier = p_tier,
      approved_at = now(), approved_by = me, kyc_reviewed_at = now(), kyc_reviewed_by = me,
      kyc_note = nullif(trim(coalesce(p_note, '')), '')
    where id = s.id;
    update public.seller_payout_accounts set verified_at = now() where seller_id = s.id and is_default;
    update public.identity_documents set verified_at = now(), verified_by = me
    where kind = 'cnic' and verified_at is null and profile_id in (
      select profile_id from public.role_assignments where seller_id = s.id and role = 'seller_owner' and revoked_at is null);
    tmpl := 'seller_kyc_approved';
  elsif p_decision in ('changes', 'reject') then
    if length(trim(coalesce(p_note, ''))) < 5 then
      raise exception 'REASON_REQUIRED' using errcode = 'check_violation';
    end if;
    update public.sellers set kyc_status = case when p_decision = 'changes' then 'changes_requested'::public.kyc_status
                                                 else 'rejected'::public.kyc_status end,
      status = case when p_decision = 'reject' then 'closed'::public.seller_status else status end,
      kyc_reviewed_at = now(), kyc_reviewed_by = me, kyc_note = trim(p_note)
    where id = s.id;
    tmpl := case when p_decision = 'changes' then 'seller_kyc_changes' else 'seller_kyc_rejected' end;
  else
    raise exception 'BAD_DECISION' using errcode = 'check_violation';
  end if;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, old_value, new_value)
  values (me, 'kyc_' || p_decision, 'seller', s.id::text,
    jsonb_build_object('kyc_status', s.kyc_status),
    jsonb_build_object('tier', p_tier, 'note', nullif(trim(coalesce(p_note, '')), '')));
  select p.* into owner from public.profiles p join public.role_assignments ra on ra.profile_id = p.id
  where ra.seller_id = s.id and ra.role = 'seller_owner' and ra.revoked_at is null limit 1;
  if owner.email is not null then
    insert into public.notifications (channel, recipient_id, recipient_email, template, locale, payload, dedupe_key)
    values ('EMAIL', owner.id, owner.email, tmpl, coalesce(owner.preferred_locale, 'ur'),
      jsonb_build_object('shop', s.business_name, 'note', coalesce(nullif(trim(coalesce(p_note, '')), ''), '-')),
      tmpl || ':' || s.id::text || ':' || extract(epoch from now())::bigint::text)
    on conflict (dedupe_key) do nothing;
  end if;
end $$;

-- 7. Admin re-approves a changed payout account; payouts resume.
create function public.approve_seller_payout_change(p_seller uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (select private.is_admin()) then
    raise exception 'ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  update public.sellers set payout_hold_until = null,
    kyc_flags = array_remove(kyc_flags, 'payout_changed')
  where id = p_seller and 'payout_changed' = any (kyc_flags);
  if not found then raise exception 'NO_PENDING_CHANGE' using errcode = 'no_data_found'; end if;
  update public.seller_payout_accounts set verified_at = now() where seller_id = p_seller and is_default;
  insert into public.audit_log (actor_id, action, entity_type, entity_id)
  values ((select auth.uid()), 'payout_change_approved', 'seller', p_seller::text);
end $$;

-- 8. Admin review queue, oldest first, with the 24-hour target.
create function public.seller_kyc_queue()
returns table (seller_id uuid, business_name text, city text, phone text, owner_name text, owner_email text,
  kyc_status public.kyc_status, submitted_at timestamptz, hours_waiting numeric, overdue boolean,
  flags text[], cnic_last4 text, payout_method public.payout_method, payout_last4 text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (select private.is_admin()) then
    raise exception 'ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  return query
  select s.id, s.business_name, c.name, s.phone, p.full_name, p.email, s.kyc_status, s.kyc_submitted_at,
    round(extract(epoch from now() - s.kyc_submitted_at) / 3600, 1),
    s.kyc_submitted_at < now() - interval '24 hours',
    s.kyc_flags,
    (select d.number_last4 from public.identity_documents d where d.profile_id = p.id and d.kind = 'cnic' limit 1),
    a.method, a.account_last4
  from public.sellers s
  left join public.cities c on c.id = s.pickup_city_id
  left join public.role_assignments ra on ra.seller_id = s.id and ra.role = 'seller_owner' and ra.revoked_at is null
  left join public.profiles p on p.id = ra.profile_id
  left join public.seller_payout_accounts a on a.seller_id = s.id and a.is_default
  where s.kyc_status = 'submitted' or 'payout_changed' = any (s.kyc_flags)
  order by s.kyc_submitted_at nulls last;
end $$;

-- 9. Reminder to admins when a review waits more than 24 hours (once per admin per day).
create function private.kyc_overdue_reminders() returns void
language plpgsql security definer set search_path = '' as $$
declare
  waiting int;
begin
  select count(*) into waiting from public.sellers
  where kyc_status = 'submitted' and kyc_submitted_at < now() - interval '24 hours';
  if waiting = 0 then return; end if;
  insert into public.notifications (channel, recipient_id, recipient_email, template, locale, payload, dedupe_key)
  select distinct 'EMAIL'::public.notify_channel, p.id, p.email, 'kyc_queue_overdue', coalesce(p.preferred_locale, 'ur'),
    jsonb_build_object('count', waiting), 'kyc_queue_overdue:' || p.id::text || ':' || current_date::text
  from public.role_assignments ra join public.profiles p on p.id = ra.profile_id
  where ra.role in ('admin', 'super_admin') and ra.revoked_at is null and p.email is not null
  on conflict (dedupe_key) do nothing;
end $$;
revoke all on function private.kyc_overdue_reminders() from public, anon, authenticated;
select cron.schedule('kyc-overdue-reminders', '5 * * * *', 'select private.kyc_overdue_reminders()');

revoke all on function public.save_seller_profile(text, uuid, text, text), public.submit_seller_cnic(text),
  public.add_seller_document(public.seller_doc_kind, text),
  public.set_seller_payout_account(public.payout_method, text, text, text), public.submit_seller_kyc(),
  public.review_seller_kyc(uuid, text, char, text), public.approve_seller_payout_change(uuid),
  public.seller_kyc_queue() from public, anon;
grant execute on function public.save_seller_profile(text, uuid, text, text), public.submit_seller_cnic(text),
  public.add_seller_document(public.seller_doc_kind, text),
  public.set_seller_payout_account(public.payout_method, text, text, text), public.submit_seller_kyc(),
  public.review_seller_kyc(uuid, text, char, text), public.approve_seller_payout_change(uuid),
  public.seller_kyc_queue() to authenticated;

-- Emails (English and Urdu).
insert into public.email_templates (template, locale, subject, body) values
('seller_kyc_approved', 'en', 'Your Raftaar Express seller account is approved',
 E'Assalam-o-Alaikum,\n\nGood news: {{shop}} is approved. You can now book pickups from your seller account.\n\nNote from our team: {{note}}\n\n—\nRaftaar Express · https://raftaarexpress.pk\nThis is an automated message; please do not reply.'),
('seller_kyc_approved', 'ur', 'Raftaar Express: آپ کا سیلر اکاؤنٹ منظور ہو گیا',
 E'السلام علیکم،\n\nخوشخبری: {{shop}} منظور ہو گیا ہے۔ اب آپ اپنے سیلر اکاؤنٹ سے پک اپ بک کر سکتے ہیں۔\n\nہماری ٹیم کا نوٹ: {{note}}\n\n—\nرفتار ایکسپریس · Raftaar Express\nhttps://raftaarexpress.pk\nیہ خودکار ای میل ہے، اس کا جواب نہ دیں۔ This is an automated message from Raftaar Express; please do not reply.'),
('seller_kyc_changes', 'en', 'Raftaar Express: please update your seller details',
 E'Assalam-o-Alaikum,\n\nWe reviewed {{shop}} and need a change before we can approve it:\n\n{{note}}\n\nPlease sign in, update the details and submit again.\n\n—\nRaftaar Express · https://raftaarexpress.pk\nThis is an automated message; please do not reply.'),
('seller_kyc_changes', 'ur', 'Raftaar Express: سیلر تفصیل میں تبدیلی درکار ہے',
 E'السلام علیکم،\n\nہم نے {{shop}} کا جائزہ لیا ہے۔ منظوری سے پہلے یہ تبدیلی درکار ہے:\n\n{{note}}\n\nبراہِ کرم لاگ اِن کر کے تفصیل درست کریں اور دوبارہ جمع کرائیں۔\n\n—\nرفتار ایکسپریس · Raftaar Express\nhttps://raftaarexpress.pk\nیہ خودکار ای میل ہے، اس کا جواب نہ دیں۔ This is an automated message from Raftaar Express; please do not reply.'),
('seller_kyc_rejected', 'en', 'Raftaar Express: seller application not approved',
 E'Assalam-o-Alaikum,\n\nWe could not approve {{shop}}.\n\nReason: {{note}}\n\nIf you think this is a mistake, please contact us at yousuf@raftaarexpress.pk.\n\n—\nRaftaar Express · https://raftaarexpress.pk\nThis is an automated message; please do not reply.'),
('seller_kyc_rejected', 'ur', 'Raftaar Express: سیلر درخواست منظور نہیں ہوئی',
 E'السلام علیکم،\n\nہم {{shop}} کی درخواست منظور نہیں کر سکے۔\n\nوجہ: {{note}}\n\nاگر آپ کے خیال میں یہ غلطی ہے تو yousuf@raftaarexpress.pk پر ہم سے رابطہ کریں۔\n\n—\nرفتار ایکسپریس · Raftaar Express\nhttps://raftaarexpress.pk\nیہ خودکار ای میل ہے، اس کا جواب نہ دیں۔ This is an automated message from Raftaar Express; please do not reply.'),
('kyc_queue_overdue', 'en', 'Raftaar Express: {{count}} seller reviews waiting over 24 hours',
 E'{{count}} seller applications have waited more than 24 hours for review. Please open the admin review queue.\n\n—\nRaftaar Express'),
('kyc_queue_overdue', 'ur', 'Raftaar Express: {{count}} سیلر درخواستیں 24 گھنٹے سے زیادہ سے منتظر',
 E'{{count}} سیلر درخواستیں 24 گھنٹے سے زیادہ سے جائزے کی منتظر ہیں۔ براہِ کرم ایڈمن کی جائزہ فہرست کھولیں۔\n\n—\nرفتار ایکسپریس')
on conflict (template, locale) do update set subject = excluded.subject, body = excluded.body, updated_at = now();
