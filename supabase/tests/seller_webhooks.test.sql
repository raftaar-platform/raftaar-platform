-- T-302 slice 2 (ADR 0039): signed webhooks. Owner only; only public https URLs; the secret is
-- never readable; each state change becomes one delivery; the signature matches the body sent;
-- a missing answer is retried. Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  u_own uuid := gen_random_uuid(); u_staff uuid := gen_random_uuid();
  sa uuid; isb uuid; city uuid; w jsonb; p uuid; failed boolean; q record; t text; sig text; sec text; n int;
begin
  select id, city_id into isb, city from public.nodes where code = 'ISB-HUB-01';
  insert into auth.users (id, email) values (u_own, 'wh-own@example.test'), (u_staff, 'wh-staff@example.test');
  insert into public.profiles (id, full_name) values (u_own, 'Ahmed'), (u_staff, 'Bilal') on conflict (id) do nothing;
  insert into public.sellers (business_name, status, kyc_status, pickup_city_id, phone, pickup_address)
  values ('Ahmed Store', 'active', 'approved', city, '+923004450001', 'House 1, Street 2, G-9') returning id into sa;
  insert into public.role_assignments (profile_id, role, seller_id) values (u_own, 'seller_owner', sa), (u_staff, 'seller_staff', sa);

  execute 'set local role authenticated';
  -- A. owner only; only public https URLs; secret shown once and never readable
  perform set_config('request.jwt.claims', json_build_object('sub', u_staff, 'role', 'authenticated')::text, true);
  failed := false;
  begin perform public.set_seller_webhook(sa, 'https://shop.example.com/hooks'); exception when insufficient_privilege then failed := true; end;
  assert failed, 'A: staff cannot set';
  perform set_config('request.jwt.claims', json_build_object('sub', u_own, 'role', 'authenticated')::text, true);
  foreach t in array array['http://shop.example.com/h', 'https://127.0.0.1/h', 'https://localhost/h',
      'https://db.internal/h', 'https://user:pw@shop.example.com/h', 'https://10.0.0.1.nip.io/h',
      'https://a.sslip.io/h'] loop
    failed := false;
    begin perform public.set_seller_webhook(sa, t); exception when check_violation then failed := true; end;
    assert failed, 'A: refused ' || t;
  end loop;
  w := public.set_seller_webhook(sa, 'https://shop.example.com/hooks');
  assert w ->> 'secret' ~ '^whsec_[A-Za-z0-9]{32}$', 'A: secret';
  failed := false;
  begin perform secret from public.seller_webhooks; exception when insufficient_privilege then failed := true; end;
  assert failed, 'A: secret not readable';
  assert (select url from public.seller_webhooks) = 'https://shop.example.com/hooks', 'A: url readable';

  -- B. each state change becomes one delivery
  execute 'reset role';
  insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id, destination_node_id,
      receiver_name, receiver_phone, receiver_address, receiver_city_id, weight_grams, cod_amount_minor, delivery_fee_minor)
  values ('PK', sa, 'api', 'intra_city', isb, isb, 'Ali', '+923001234569', 'House 5, Street 6', city, 400, 0, 15000)
  returning id into p;
  update public.parcels set state = 'CONFIRMED' where id = p;
  update public.parcels set state = 'PICKED' where id = p;
  n := (select count(*) from public.webhook_deliveries where seller_id = sa);
  assert n = (select count(*) from public.parcel_events where parcel_id = p and to_state is not null), 'B: one per event';
  assert n >= 2, 'B: deliveries made';
  assert exists (select 1 from public.webhook_deliveries where payload -> 'data' ->> 'state' = 'PICKED'
                 and payload ->> 'type' = 'parcel.state_changed'), 'B: payload';

  -- C. sending: the signature is HMAC-SHA256 of "<t>.<body>" with the shop's secret
  assert private.send_due_webhooks() = n, 'C: all handed over';
  sec := w ->> 'secret';
  select * into q from net.http_request_queue order by id desc limit 1;
  t := substring(q.headers ->> 'x-raftaar-signature' from 't=([0-9]+)');
  sig := substring(q.headers ->> 'x-raftaar-signature' from 'v1=([0-9a-f]{64})');
  assert sig = encode(extensions.hmac(t || '.' || convert_from(q.body, 'UTF8'), sec, 'sha256'), 'hex'), 'C: signature matches body';
  assert q.url = 'https://shop.example.com/hooks', 'C: url';
  assert private.send_due_webhooks() = 0, 'C: not sent twice while waiting';

  -- D. no answer after 5 minutes: retried later, not lost
  update public.webhook_deliveries set handed_over_at = now() - interval '6 minutes' where seller_id = sa;
  perform private.send_due_webhooks();
  assert (select bool_and(status = 'PENDING' and request_id is null and next_attempt_at > now() and attempts = 1)
          from public.webhook_deliveries where seller_id = sa), 'D: scheduled for retry';

  -- E. turning it off stops pending deliveries
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_own, 'role', 'authenticated')::text, true);
  assert public.disable_seller_webhook(sa) = 'ok', 'E: off';
  execute 'reset role';
  assert not exists (select 1 from public.webhook_deliveries where seller_id = sa and status = 'PENDING'), 'E: nothing pending';

  raise exception 'ALL_TESTS_PASSED';
end $$;
