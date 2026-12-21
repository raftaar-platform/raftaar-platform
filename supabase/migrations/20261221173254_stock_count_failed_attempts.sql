-- T-153 (corridor-day simulation): a parcel whose delivery attempt failed comes back to the hub
-- with the rider, so the evening blind count must expect it. It was reported as 'extra'.
create or replace function public.close_stock_count(p_count uuid, p_note text) returns jsonb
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
  where p.current_node_id = c.node_id and p.state in ('IN_HUB', 'DEST_HUB', 'ON_HOLD', 'RTO_INITIATED', 'ATTEMPT_FAILED');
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
