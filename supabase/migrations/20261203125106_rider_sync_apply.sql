-- T-062: rider PWA offline outbox. Events the rider app saved while offline arrive through
-- submit_offline_events (T-024, stored once per client event id). This applies the caller's
-- own pending events, in the order they were made on the phone, through the same database
-- functions the online screens use, so every rule (rider owns the parcel, state edges,
-- reasons) is checked exactly as if the rider had been online. Nothing new is decided here.
--
-- Supported now: attempt_failed {awb, reason, lat?, lng?, accuracy_m?}.
-- Delivery with proof needs a photo upload and a code check, so it stays online-only until
-- T-064 (offline code hash). Unknown event types are REJECTED, never guessed.

create function public.apply_my_sync_events(p_limit int default 100) returns jsonb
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
      else
        st := 'REJECTED';
        res := jsonb_build_object('ok', false, 'error', 'UNKNOWN_EVENT');
      end if;
    exception when others then
      code := split_part(sqlerrm, ':', 1);
      -- The parcel moved on while the phone was offline (delivered, reassigned, already failed).
      st := case when code in ('NOT_YOUR_PARCEL', 'NOT_OUT_FOR_DELIVERY') then 'CONFLICT' else 'REJECTED' end;
      res := jsonb_build_object('ok', false, 'error', left(code, 60));
    end;
    update public.sync_inbox set status = st, result = res, processed_at = now() where id = e.id;
    out := out || jsonb_build_object('client_event_id', e.client_event_id, 'status', st, 'result', res);
  end loop;
  return out;
end $$;

revoke all on function public.apply_my_sync_events(int) from public, anon;
grant execute on function public.apply_my_sync_events(int) to authenticated;
