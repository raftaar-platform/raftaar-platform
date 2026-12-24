-- T-548 (T-039 fix #6): a buyer reports a problem from the tracking page, no account needed.
--
-- Why a separate table and not public.disputes: a dispute is the seller's complaint and, while
-- open, holds that parcel's payout (money rule, ADR 0027). A buyer report must never hold the
-- seller's money or use up the parcel's one open complaint. So buyer reports sit beside
-- complaints: the seller sees them on /seller/complaints, ops on /admin/complaints, and ops can
-- open a real complaint or contact the seller from there.
--
-- Checks: valid tracking number; the phone must match the parcel's buyer phone (compared in the
-- database, never returned); 5 tries a minute per parcel and 20 per caller; 10 wrong phones a day
-- per parcel locks it for the day; one open report per parcel; up to 14 days after delivery or
-- return. The phone is not stored. Nothing about the buyer or seller is returned to the caller.

create table public.parcel_problem_reports (
  id           uuid primary key default gen_random_uuid(),
  report_no    bigint generated always as identity,
  ref          text generated always as ('RXP-' || lpad(report_no::text, 6, '0')) stored,
  parcel_id    uuid not null references public.parcels (id) on delete restrict,
  reason       text not null check (reason in ('LATE', 'DAMAGED', 'WRONG_ITEM', 'RIDER_BEHAVIOUR', 'COD_AMOUNT', 'OTHER')),
  note         text check (note is null or length(note) <= 500),
  status       text not null default 'OPEN' check (status in ('OPEN', 'CLOSED')),
  closing_note text,
  closed_by    uuid references public.profiles (id),
  closed_at    timestamptz,
  created_at   timestamptz not null default now(),
  constraint closed_has_note check (status = 'OPEN' or (closing_note is not null and closed_at is not null))
);
create unique index parcel_problem_one_open on public.parcel_problem_reports (parcel_id) where status = 'OPEN';
create index parcel_problem_status_idx on public.parcel_problem_reports (status, created_at);
alter table public.parcel_problem_reports enable row level security;
revoke all on public.parcel_problem_reports from public, anon, authenticated;

create table private.problem_report_fails (
  awb text not null,
  at  timestamptz not null default now()
);
create index problem_report_fails_idx on private.problem_report_fails (awb, at);

-- Pakistani mobile in any common form (0300…, 92300…, +92 300…) -> +92300…; null if not one.
create function private.pk_phone(p text) returns text
language sql immutable set search_path = '' as $$
  select case
    when d ~ '^03[0-9]{9}$' then '+92' || substr(d, 2)
    when d ~ '^923[0-9]{9}$' then '+' || d
    when d ~ '^3[0-9]{9}$' then '+92' || d
    else null end
  from (select regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g') as d) x;
$$;

create function public.report_parcel_problem(p_awb text, p_phone text, p_reason text, p_note text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_awb text := upper(regexp_replace(coalesce(p_awb, ''), '[^0-9A-Za-z]', '', 'g'));
  hdrs jsonb := coalesce(nullif(current_setting('request.headers', true), '')::jsonb, '{}'::jsonb);
  caller text := coalesce(hdrs ->> 'cf-connecting-ip', split_part(hdrs ->> 'x-forwarded-for', ',', 1), 'unknown');
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  p public.parcels%rowtype;
  closed_at timestamptz;
  r public.parcel_problem_reports%rowtype;
begin
  if p_reason is null or p_reason not in ('LATE', 'DAMAGED', 'WRONG_ITEM', 'RIDER_BEHAVIOUR', 'COD_AMOUNT', 'OTHER') then
    return jsonb_build_object('ok', false, 'error', 'BAD_REASON');
  end if;
  if v_note is not null and length(v_note) > 500 then
    return jsonb_build_object('ok', false, 'error', 'NOTE_TOO_LONG');
  end if;
  if v_awb !~ '^RE[A-Z]{2}[0-9]{10}$'
     or private.luhn_check_digit(substr(v_awb, 5, 9))::text <> substr(v_awb, 14, 1) then
    return jsonb_build_object('ok', false, 'error', 'NOT_MATCHED');
  end if;
  if not private.track_hit('problem-caller:' || md5(caller), 20)
     or not private.track_hit('problem-awb:' || v_awb, 5)
     or (select count(*) from private.problem_report_fails f
         where f.awb = v_awb and f.at > now() - interval '1 day') >= 10 then
    return jsonb_build_object('ok', false, 'error', 'RATE_LIMITED');
  end if;

  select * into p from public.parcels x where x.awb = v_awb;
  if p.id is null or private.pk_phone(p_phone) is null or private.pk_phone(p_phone) <> p.receiver_phone then
    insert into private.problem_report_fails (awb) values (v_awb);
    if random() < 0.01 then
      delete from private.problem_report_fails where at < now() - interval '2 days';
    end if;
    return jsonb_build_object('ok', false, 'error', 'NOT_MATCHED');
  end if;

  closed_at := private.parcel_closed_at(p.id);
  if closed_at is not null and closed_at < now() - interval '14 days' then
    return jsonb_build_object('ok', false, 'error', 'WINDOW_CLOSED');
  end if;

  select * into r from public.parcel_problem_reports x where x.parcel_id = p.id and x.status = 'OPEN';
  if r.id is not null then
    return jsonb_build_object('ok', true, 'ref', r.ref, 'already', true);
  end if;

  insert into public.parcel_problem_reports (parcel_id, reason, note)
  values (p.id, p_reason, v_note) returning * into r;
  insert into public.parcel_events (parcel_id, event_type, occurred_at, payload)
  values (p.id, 'buyer_problem_reported', now(), jsonb_build_object('report', r.id, 'reason', p_reason));
  return jsonb_build_object('ok', true, 'ref', r.ref, 'already', false);
end $$;

-- Seller: reports on their own parcels (newest 50).
create function public.my_parcel_problems() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', r.id, 'ref', r.ref, 'awb', p.awb, 'reason', r.reason, 'note', r.note, 'status', r.status,
      'closing_note', r.closing_note, 'created_at', r.created_at, 'closed_at', r.closed_at)
    order by r.created_at desc), '[]'::jsonb)
  from (select * from public.parcel_problem_reports x
        where x.parcel_id in (select pp.id from public.parcels pp where pp.seller_id in (select private.my_seller_ids()))
        order by x.created_at desc limit 50) r
  join public.parcels p on p.id = r.parcel_id;
$$;

-- Ops (admin, finance, hub manager; 2FA): open reports oldest first, then the last 20 closed.
create function public.parcel_problem_queue() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_any_role(array['super_admin', 'admin', 'finance', 'hub_manager']::public.app_role[]) then
    raise exception 'ONLY_OPS' using errcode = 'insufficient_privilege';
  end if;
  return coalesce((
    select jsonb_agg(row_to_json(q)::jsonb order by q.open_first, q.sort_at)
    from (
      select r.id, r.ref, p.awb, s.business_name as seller, r.reason, r.note, r.status, r.closing_note,
             r.created_at, r.closed_at, (r.status <> 'OPEN') as open_first,
             case when r.status = 'OPEN' then extract(epoch from r.created_at) else -extract(epoch from r.closed_at) end as sort_at
      from public.parcel_problem_reports r
      join public.parcels p on p.id = r.parcel_id
      join public.sellers s on s.id = p.seller_id
      where r.status = 'OPEN'
         or r.id in (select x.id from public.parcel_problem_reports x where x.status = 'CLOSED' order by x.closed_at desc limit 20)
    ) q), '[]'::jsonb);
end $$;

create function public.close_parcel_problem(p_report uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_note text := btrim(coalesce(p_note, ''));
begin
  if not private.has_any_role(array['super_admin', 'admin', 'finance', 'hub_manager']::public.app_role[]) then
    raise exception 'ONLY_OPS' using errcode = 'insufficient_privilege';
  end if;
  if length(v_note) < 5 or length(v_note) > 1000 then
    raise exception 'NOTE_REQUIRED' using errcode = 'check_violation';
  end if;
  update public.parcel_problem_reports
     set status = 'CLOSED', closing_note = v_note, closed_by = (select auth.uid()), closed_at = now()
   where id = p_report and status = 'OPEN';
  if not found then
    raise exception 'NOT_OPEN' using errcode = 'no_data_found';
  end if;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values ((select auth.uid()), 'close_parcel_problem', 'parcel_problem_reports', p_report::text,
          jsonb_build_object('note', v_note));
end $$;

revoke all on function private.pk_phone(text) from public, anon, authenticated;
revoke all on function public.report_parcel_problem(text, text, text, text), public.my_parcel_problems(),
  public.parcel_problem_queue(), public.close_parcel_problem(uuid, text) from public;
grant execute on function public.report_parcel_problem(text, text, text, text) to anon, authenticated;
grant execute on function public.my_parcel_problems(), public.parcel_problem_queue(),
  public.close_parcel_problem(uuid, text) to authenticated;
