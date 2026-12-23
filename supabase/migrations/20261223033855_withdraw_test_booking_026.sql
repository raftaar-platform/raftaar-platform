-- The pre-launch test booking REPK0000000026 is withdrawn at the founder's request (23 Dec 2026),
-- like REPK0000000018 before it. Cancelled, not deleted, so the audit trail stays complete.
do $$
declare p public.parcels;
begin
  for p in select * from public.parcels where awb = 'REPK0000000026' and state in ('BOOKED', 'CONFIRMED') loop
    update public.parcels set state = 'CANCELLED' where id = p.id;
    update public.buyer_links set expires_at = now() where parcel_id = p.id and expires_at > now();
    insert into public.parcel_events (parcel_id, event_type, from_state, to_state, occurred_at, payload)
    values (p.id, 'admin_cancelled', p.state, 'CANCELLED', now(),
      jsonb_build_object('reason', 'Pre-launch test booking withdrawn at the founder''s request'));
    insert into public.audit_log (action, entity_type, entity_id, old_value, new_value)
    values ('parcel.admin_cancel', 'parcel', p.id::text, jsonb_build_object('state', p.state),
      jsonb_build_object('state', 'CANCELLED', 'reason', 'pre-launch test booking'));
  end loop;
end $$;
