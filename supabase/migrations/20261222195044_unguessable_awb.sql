-- T-204 hardening (founder request, 23 Dec 2026): tracking numbers must not be guessable.
-- Until now the 9-digit serial counted up (…0000000018, …0000000026), so anyone could try the
-- next numbers on the tracking page. New numbers use a random 9-digit serial from a secure
-- random source; the format (RE + country + 9 digits + Luhn check digit) and every country
-- (PK, SA, AE, BD, MY) stay the same, so labels, scanners and typing checks keep working.
-- awb_counters still counts how many numbers each country has issued.
create or replace function private.next_awb(country char(2)) returns text
language plpgsql volatile set search_path = '' as $$
declare
  v_serial bigint;
  v_awb text;
begin
  update private.awb_counters set last_serial = least(last_serial + 1, 999999999)
  where country_code = country;
  if not found then
    raise exception 'No AWB counter for country %', country;
  end if;
  for i in 1..25 loop
    -- 100000000..999999999: always 9 significant digits, never a short-looking number.
    v_serial := 100000000 + (('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint % 900000000);
    v_awb := private.format_awb(country, v_serial);
    if not exists (select 1 from public.parcels where awb = v_awb) then
      return v_awb;
    end if;
  end loop;
  raise exception 'Could not allocate a tracking number for %', country;
end $$;

-- The pre-launch test bookings REPK0000000018 and REPK0000000026 are withdrawn at the founder's request. Cancelled,
-- not deleted, so the audit trail stays complete; it can no longer be picked up or delivered.
do $$
declare p public.parcels;
begin
  for p in select * from public.parcels where awb in ('REPK0000000018', 'REPK0000000026') and state in ('BOOKED', 'CONFIRMED') loop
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
