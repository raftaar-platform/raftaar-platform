-- T-063 part 2: the rider's offline outbox also carries seller-pickup scans and failed pickups,
-- applied through the same functions as the online screen (rider_pickup_scan, rider_pickup_failed).
-- Completing a pickup needs the seller's signature upload, so it stays online-only.
-- A pickup reassigned, closed or already scanned while offline comes back as CONFLICT.

create or replace function public.apply_my_sync_events(p_limit int default 100) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  e public.sync_inbox;
  out jsonb := '[]'::jsonb;
  st public.sync_status;
  res jsonb;
  code text;
begin
  if me is null then
    raise exception 'NOT_SIGNED_IN' using errcode = 'insufficient_privilege';
  end if;
  for e in
    select * from public.sync_inbox
    where actor_id = me and status = 'RECEIVED'
    order by client_created_at, id
    limit least(greatest(coalesce(p_limit, 100), 1), 200)
    for update skip locked
  loop
    begin
      if e.event_type = 'attempt_failed' then
        perform public.rider_attempt_failed(
          e.payload ->> 'awb', e.payload ->> 'reason',
          nullif(e.payload ->> 'lat', '')::numeric, nullif(e.payload ->> 'lng', '')::numeric,
          nullif(e.payload ->> 'accuracy_m', '')::numeric);
        st := 'APPLIED';
        res := jsonb_build_object('ok', true);
      elsif e.event_type = 'pickup_scan' then
        res := public.rider_pickup_scan(
          nullif(e.payload ->> 'pickup', '')::uuid, e.payload ->> 'awb',
          nullif(e.payload ->> 'lat', '')::numeric, nullif(e.payload ->> 'lng', '')::numeric,
          nullif(e.payload ->> 'accuracy_m', '')::numeric) || jsonb_build_object('ok', true);
        st := 'APPLIED';
      elsif e.event_type = 'pickup_failed' then
        res := public.rider_pickup_failed(
          nullif(e.payload ->> 'pickup', '')::uuid, e.payload ->> 'reason',
          nullif(e.payload ->> 'lat', '')::numeric, nullif(e.payload ->> 'lng', '')::numeric,
          nullif(e.payload ->> 'accuracy_m', '')::numeric) || jsonb_build_object('ok', true);
        st := 'APPLIED';
      else
        st := 'REJECTED';
        res := jsonb_build_object('ok', false, 'error', 'UNKNOWN_EVENT');
      end if;
    exception when others then
      code := split_part(sqlerrm, ':', 1);
      -- The parcel moved on while the phone was offline (delivered, reassigned, already failed).
      st := case when code in ('NOT_YOUR_PARCEL', 'NOT_OUT_FOR_DELIVERY', 'NOT_FOUND', 'PICKUP_CLOSED',
                                 'ALREADY_SCANNED_COMPLETE_INSTEAD', 'NOT_PICKABLE') then 'CONFLICT' else 'REJECTED' end;
      res := jsonb_build_object('ok', false, 'error', left(code, 60));
    end;
    update public.sync_inbox set status = st, result = res, processed_at = now() where id = e.id;
    out := out || jsonb_build_object('client_event_id', e.client_event_id, 'status', st, 'result', res);
  end loop;
  return out;
end $$;
