-- T-139 (FL-19): deposit slip photos, bank and Raast statement matching, daily-close watch.
-- No ledger rule changes: a deposit still posts NODE_CASH -> COMPANY_BANK when recorded
-- (T-022). Matching only proves that money arrived in the bank; finance resolves the rest.

-- 1. Deposit slip photos (private; path = <node id>/<uuid>.jpg).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('deposit-slips', 'deposit-slips', false, 5242880, array['image/jpeg', 'image/png'])
on conflict (id) do nothing;

create policy deposit_slips_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'deposit-slips'
  and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
  and (select private.can_work_node(((storage.foldername(name))[1])::uuid))
);
create policy deposit_slips_read on storage.objects for select to authenticated using (
  bucket_id = 'deposit-slips' and (
    (select private.is_admin()) or (select private.has_any_role(array['finance']::public.app_role[]))
    or ((storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
        and (select private.can_work_node(((storage.foldername(name))[1])::uuid))))
);

-- A slip path, when given, must be an uploaded photo in that node's folder.
create function private.bank_deposit_slip_check() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.slip_path is not null and not exists (
    select 1 from storage.objects
    where bucket_id = 'deposit-slips' and name = new.slip_path
      and (storage.foldername(name))[1] = new.node_id::text) then
    raise exception 'SLIP_PHOTO_MISSING' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger bank_deposits_slip_check before insert on public.bank_deposits
  for each row execute function private.bank_deposit_slip_check();

-- 2. Bank and Raast statement lines that finance imports.
create table public.bank_statement_lines (
  id                 uuid primary key default gen_random_uuid(),
  channel            text not null check (channel in ('BANK', 'RAAST')),
  value_date         date not null,
  amount_minor       bigint not null check (amount_minor > 0),
  currency           char(3) not null default 'PKR',
  reference          text not null check (char_length(reference) between 1 and 140),
  line_key           text not null unique,
  matched_deposit_id uuid unique references public.bank_deposits (id),
  matched_by         uuid references public.profiles (id),
  matched_at         timestamptz,
  match_note         text check (match_note is null or char_length(match_note) <= 300),
  imported_by        uuid not null references public.profiles (id),
  created_at         timestamptz not null default now(),
  constraint matched_together check ((matched_deposit_id is null) = (matched_at is null))
);
create index bank_statement_lines_open_idx on public.bank_statement_lines (value_date) where matched_deposit_id is null;
alter table public.bank_statement_lines enable row level security;
create policy bank_statement_lines_read on public.bank_statement_lines for select to authenticated using (
  (select private.is_admin()) or (select private.has_any_role(array['finance']::public.app_role[])));

create function private.is_finance() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_admin() or private.has_any_role(array['finance']::public.app_role[]);
$$;

-- Auto-match: slip number appears in the bank reference, same amount and currency,
-- bank date 0-7 days after the deposit, and exactly one candidate on each side.
create function private.auto_match_bank_lines(p_me uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  l record;
  dep uuid;
  n integer := 0;
begin
  for l in select * from public.bank_statement_lines where matched_deposit_id is null order by value_date, id loop
    select d.id into dep from public.bank_deposits d
    where d.amount_minor = l.amount_minor and d.currency = l.currency
      and position(d.slip_no in upper(l.reference)) > 0
      and l.value_date between d.deposited_on and d.deposited_on + 7
      and not exists (select 1 from public.bank_statement_lines x where x.matched_deposit_id = d.id);
    if found and (
      select count(*) from public.bank_deposits d
      where d.amount_minor = l.amount_minor and d.currency = l.currency
        and position(d.slip_no in upper(l.reference)) > 0
        and l.value_date between d.deposited_on and d.deposited_on + 7
        and not exists (select 1 from public.bank_statement_lines x where x.matched_deposit_id = d.id)) = 1 then
      update public.bank_statement_lines
      set matched_deposit_id = dep, matched_by = p_me, matched_at = now(), match_note = 'auto'
      where id = l.id;
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

-- p_lines: [{channel, value_date, amount_minor, reference}]. Repeated lines are skipped.
create function public.import_bank_lines(p_lines jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  l jsonb;
  ch text; vd date; amt bigint; ref text; k text;
  added integer := 0; skipped integer := 0; matched integer;
begin
  if not private.is_finance() then
    raise exception 'FINANCE_ONLY' using errcode = 'insufficient_privilege';
  end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 or jsonb_array_length(p_lines) > 2000 then
    raise exception 'LINES_REQUIRED' using errcode = 'check_violation';
  end if;
  for l in select * from jsonb_array_elements(p_lines) loop
    ch := upper(coalesce(l ->> 'channel', 'BANK'));
    begin
      vd := (l ->> 'value_date')::date;
      amt := (l ->> 'amount_minor')::bigint;
    exception when others then
      raise exception 'BAD_LINE' using errcode = 'check_violation';
    end;
    ref := btrim(coalesce(l ->> 'reference', ''));
    if ch not in ('BANK', 'RAAST') or vd is null or amt is null or amt <= 0 or ref = ''
       or char_length(ref) > 140 or vd > private.pk_now()::date or vd < private.pk_now()::date - 120 then
      raise exception 'BAD_LINE' using errcode = 'check_violation';
    end if;
    k := md5(ch || '|' || vd || '|' || amt || '|' || upper(ref));
    insert into public.bank_statement_lines (channel, value_date, amount_minor, reference, line_key, imported_by)
    values (ch, vd, amt, ref, k, me)
    on conflict (line_key) do nothing;
    if found then added := added + 1; else skipped := skipped + 1; end if;
  end loop;
  matched := private.auto_match_bank_lines(me);
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'bank_lines_imported', 'bank', 'statement',
    jsonb_build_object('added', added, 'skipped', skipped, 'auto_matched', matched));
  return jsonb_build_object('added', added, 'skipped', skipped, 'auto_matched', matched);
end $$;

-- Manual match: amounts and currency must agree; a note is required.
create function public.match_bank_line(p_line uuid, p_deposit uuid, p_note text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  l public.bank_statement_lines;
  d public.bank_deposits;
begin
  if not private.is_finance() then
    raise exception 'FINANCE_ONLY' using errcode = 'insufficient_privilege';
  end if;
  if char_length(btrim(coalesce(p_note, ''))) < 5 then return 'note'; end if;
  select * into l from public.bank_statement_lines where id = p_line for update;
  if not found then return 'no_line'; end if;
  if l.matched_deposit_id is not null then return 'line_matched'; end if;
  select * into d from public.bank_deposits where id = p_deposit;
  if not found then return 'no_deposit'; end if;
  if exists (select 1 from public.bank_statement_lines where matched_deposit_id = d.id) then return 'deposit_matched'; end if;
  if d.amount_minor <> l.amount_minor or d.currency <> l.currency then return 'amount'; end if;
  update public.bank_statement_lines
  set matched_deposit_id = d.id, matched_by = me, matched_at = now(), match_note = btrim(p_note)
  where id = l.id;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'bank_line_matched', 'bank_deposit', d.id::text,
    jsonb_build_object('line', l.id, 'note', btrim(p_note)));
  return 'ok';
end $$;

-- What finance works from: unmatched deposits (late after 3 days), unmatched bank lines,
-- shorts still open and yesterday's missing closes at nodes that hold cash.
create function public.bank_match_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  today date := private.pk_now()::date;
begin
  if not private.is_finance() then
    raise exception 'FINANCE_ONLY' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object(
    'deposits', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', d.id, 'node', n.code, 'amount_minor', d.amount_minor, 'slip', d.slip_no,
        'on', d.deposited_on, 'age_days', today - d.deposited_on, 'late', today - d.deposited_on > 3,
        'has_photo', d.slip_path is not null) order by d.deposited_on, d.slip_no)
      from public.bank_deposits d join public.nodes n on n.id = d.node_id
      where not exists (select 1 from public.bank_statement_lines x where x.matched_deposit_id = d.id)), '[]'::jsonb),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', l.id, 'channel', l.channel, 'on', l.value_date, 'amount_minor', l.amount_minor,
        'reference', l.reference) order by l.value_date, l.id)
      from public.bank_statement_lines l where l.matched_deposit_id is null), '[]'::jsonb),
    'shorts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'node', n.code, 'on', c.business_date, 'short_minor', -c.difference_minor, 'reason', c.reason)
        order by c.business_date)
      from public.cash_closes c join public.nodes n on n.id = c.node_id
      where c.status = 'SHORT_PENDING'), '[]'::jsonb),
    'missing_closes', coalesce((
      select jsonb_agg(jsonb_build_object('node', n.code, 'cash_minor', private.node_cash_minor(n.id)) order by n.code)
      from public.nodes n
      where n.active and private.node_cash_minor(n.id) > 0
        and not exists (select 1 from public.cash_closes c where c.node_id = n.id and c.business_date = today - 1)), '[]'::jsonb),
    'matched_count', (select count(*) from public.bank_statement_lines where matched_deposit_id is not null)
  );
end $$;

revoke all on function private.is_finance(), private.auto_match_bank_lines(uuid),
  private.bank_deposit_slip_check() from public, anon, authenticated;
revoke all on function public.import_bank_lines(jsonb), public.match_bank_line(uuid, uuid, text),
  public.bank_match_overview() from public, anon;
grant execute on function public.import_bank_lines(jsonb), public.match_bank_line(uuid, uuid, text),
  public.bank_match_overview() to authenticated;
