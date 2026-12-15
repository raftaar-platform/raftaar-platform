-- T-137 (FL-32): daily blind stock count and day close at each node.
--   * Staff scan every parcel on the shelf; while counting they see only their own scan total.
--   * Day close (hub manager or admin) compares the scans with the parcels the system has at the
--     node (states IN_HUB, DEST_HUB, ON_HOLD, RTO_INITIATED; same list as
--     packages/domain/src/stock-count.ts) and stores missing / extra. Any difference needs a note.
--   * One count per node per Pakistan business day. Closed counts never change.

create table public.stock_counts (
  id             uuid primary key default gen_random_uuid(),
  node_id        uuid not null references public.nodes (id),
  business_date  date not null,
  status         text not null default 'OPEN' check (status in ('OPEN', 'CLOSED')),
  started_by     uuid references public.profiles (id),
  started_at     timestamptz not null default now(),
  closed_by      uuid references public.profiles (id),
  closed_at      timestamptz,
  expected       int,
  counted        int,
  missing        text[],
  extra          text[],
  close_note     text check (close_note is null or length(trim(close_note)) between 5 and 1000),
  unique (node_id, business_date),
  check ((status = 'CLOSED') = (closed_at is not null))
);

create table public.stock_count_scans (
  count_id    uuid not null references public.stock_counts (id) on delete restrict,
  awb         text not null check (awb ~ '^[A-Z]{4}[0-9]{10}$'),
  scanned_by  uuid references public.profiles (id),
  scanned_at  timestamptz not null default now(),
  primary key (count_id, awb)
);

alter table public.stock_counts enable row level security;
alter table public.stock_count_scans enable row level security;
-- Staff may read closed counts only (blind while counting); scans are read through functions.
grant select on public.stock_counts to authenticated;
create policy stock_counts_read on public.stock_counts for select to authenticated using (
  status = 'CLOSED' and (node_id in (select private.my_node_ids()) or (select private.is_admin()))
);

create function private.pk_today() returns date language sql stable set search_path = '' as $$
  select (now() at time zone 'Asia/Karachi')::date
$$;

-- Start today's count (or return the open one).
create function public.start_stock_count(p_node uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  c public.stock_counts%rowtype;
begin
  if not private.works_at(p_node) then
    raise exception 'NOT_STAFF_AT_THIS_NODE' using errcode = 'insufficient_privilege';
  end if;
  select * into c from public.stock_counts where node_id = p_node and business_date = private.pk_today();
  if found then
    if c.status = 'CLOSED' then raise exception 'DAY_ALREADY_CLOSED' using errcode = 'check_violation'; end if;
    return c.id;
  end if;
  insert into public.stock_counts (node_id, business_date, started_by)
  values (p_node, private.pk_today(), (select auth.uid()))
  returning id into c.id;
  return c.id;
end $$;

-- Scan one parcel. Returns only how many have been scanned (the count stays blind).
create function public.scan_stock(p_count uuid, p_awb text) returns int
language plpgsql security definer set search_path = '' as $$
declare
  c public.stock_counts%rowtype;
  a text := upper(regexp_replace(coalesce(p_awb, ''), '[\s-]', '', 'g'));
  n int;
begin
  select * into c from public.stock_counts where id = p_count;
  if not found then raise exception 'COUNT_NOT_FOUND' using errcode = 'no_data_found'; end if;
  if not private.works_at(c.node_id) then
    raise exception 'NOT_STAFF_AT_THIS_NODE' using errcode = 'insufficient_privilege';
  end if;
  if c.status <> 'OPEN' then raise exception 'DAY_ALREADY_CLOSED' using errcode = 'check_violation'; end if;
  if a !~ '^[A-Z]{4}[0-9]{10}$' then raise exception 'BAD_AWB' using errcode = 'check_violation'; end if;
  insert into public.stock_count_scans (count_id, awb, scanned_by) values (c.id, a, (select auth.uid()))
  on conflict do nothing;
  select count(*) into n from public.stock_count_scans where count_id = c.id;
  return n;
end $$;

-- Hub manager closes the day: compares and stores the result. Note required on any difference.
create function public.close_stock_count(p_count uuid, p_note text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c public.stock_counts%rowtype;
  v_expected text[];
  v_scanned text[];
  v_missing text[];
  v_extra text[];
begin
  select * into c from public.stock_counts where id = p_count for update;
  if not found then raise exception 'COUNT_NOT_FOUND' using errcode = 'no_data_found'; end if;
  if not (private.is_admin() or exists (
    select 1 from public.role_assignments ra
    where ra.profile_id = (select auth.uid()) and ra.revoked_at is null
      and ra.node_id = c.node_id and ra.role = 'hub_manager')) then
    raise exception 'NOT_HUB_MANAGER' using errcode = 'insufficient_privilege';
  end if;
  if c.status <> 'OPEN' then raise exception 'DAY_ALREADY_CLOSED' using errcode = 'check_violation'; end if;
  select coalesce(array_agg(p.awb order by p.awb), '{}') into v_expected from public.parcels p
  where p.current_node_id = c.node_id and p.state in ('IN_HUB', 'DEST_HUB', 'ON_HOLD', 'RTO_INITIATED');
  select coalesce(array_agg(s.awb order by s.awb), '{}') into v_scanned from public.stock_count_scans s
  where s.count_id = c.id;
  select coalesce(array_agg(x order by x), '{}') into v_missing from unnest(v_expected) x where x <> all (v_scanned);
  select coalesce(array_agg(x order by x), '{}') into v_extra from unnest(v_scanned) x where x <> all (v_expected);
  if (cardinality(v_missing) > 0 or cardinality(v_extra) > 0)
     and (p_note is null or length(trim(p_note)) < 5) then
    raise exception 'NOTE_REQUIRED' using errcode = 'check_violation';
  end if;
  update public.stock_counts
  set status = 'CLOSED', closed_by = (select auth.uid()), closed_at = now(),
      expected = cardinality(v_expected), counted = cardinality(v_scanned),
      missing = v_missing, extra = v_extra, close_note = nullif(trim(coalesce(p_note, '')), '')
  where id = c.id;
  return jsonb_build_object('expected', cardinality(v_expected), 'counted', cardinality(v_scanned),
    'missing', to_jsonb(v_missing), 'extra', to_jsonb(v_extra));
end $$;

-- Closed counts cannot change.
create function private.stock_counts_lock() returns trigger language plpgsql set search_path = '' as $$
begin
  if old.status = 'CLOSED' then raise exception 'DAY_ALREADY_CLOSED' using errcode = 'check_violation'; end if;
  return new;
end $$;
create trigger stock_counts_lock before update or delete on public.stock_counts
  for each row execute function private.stock_counts_lock();

revoke all on function public.start_stock_count(uuid), public.scan_stock(uuid, text),
  public.close_stock_count(uuid, text) from public, anon;
grant execute on function public.start_stock_count(uuid), public.scan_stock(uuid, text),
  public.close_stock_count(uuid, text) to authenticated;
