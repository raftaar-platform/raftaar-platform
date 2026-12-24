-- T-302 slice 2 (ADR 0039): signed webhooks. A seller's own system gets a POST each time one of
-- its parcels changes state, so it no longer has to ask.
--   * One https URL per shop (owner only). A signing secret (whsec_ + 32 characters) is shown
--     once; the column is not granted to any app role.
--   * Every parcel event of the shop becomes a delivery: {"id","type":"parcel.state_changed",
--     "created_at","data":{"awb","state","previous_state","reason","at"}}.
--   * Header X-Raftaar-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<body>">.
--   * Sent through pg_net every 30 seconds; a 2xx answer counts as delivered. Otherwise retried
--     after 1, 2, 4, 8, 16 minutes; after 6 tries it is marked FAILED.
--   * Only public https hosts: no IP addresses, localhost or internal names.

create table public.seller_webhooks (
  seller_id   uuid primary key references public.sellers (id),
  url         text not null check (char_length(url) <= 300),
  secret      text not null check (secret ~ '^whsec_[A-Za-z0-9]{32}$'),
  active      boolean not null default true,
  created_by  uuid not null references public.profiles (id),
  created_at  timestamptz not null default now()
);

create table public.webhook_deliveries (
  id               uuid primary key default gen_random_uuid(),
  seller_id        uuid not null references public.sellers (id),
  parcel_event_id  bigint not null,
  payload          jsonb not null,
  status           text not null default 'PENDING' check (status in ('PENDING', 'DELIVERED', 'FAILED')),
  attempts         smallint not null default 0,
  request_id       bigint,
  handed_over_at   timestamptz,
  next_attempt_at  timestamptz not null default now(),
  last_status      int,
  last_error       text,
  delivered_at     timestamptz,
  created_at       timestamptz not null default now(),
  unique (seller_id, parcel_event_id)
);
create index webhook_deliveries_due on public.webhook_deliveries (next_attempt_at) where status = 'PENDING';
create index webhook_deliveries_seller on public.webhook_deliveries (seller_id, created_at desc);

alter table public.seller_webhooks enable row level security;
alter table public.webhook_deliveries enable row level security;
create policy webhook_read on public.seller_webhooks for select to authenticated using (
  seller_id in (select private.my_seller_ids()) or (select private.is_admin()));
create policy webhook_delivery_read on public.webhook_deliveries for select to authenticated using (
  seller_id in (select private.my_seller_ids()) or (select private.is_admin()));
grant select (seller_id, url, active, created_by, created_at) on public.seller_webhooks to authenticated;
grant select (id, seller_id, status, attempts, last_status, last_error, delivered_at, created_at, next_attempt_at, payload)
  on public.webhook_deliveries to authenticated;

-- A public https URL: no credentials, IP literals, localhost or internal names.
create function private.webhook_url_ok(p_url text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(p_url, '') ~ '^https://[A-Za-z0-9.-]+\.[A-Za-z]{2,}(:443)?(/[A-Za-z0-9._~/?&=%-]*)?$'
     and lower(coalesce(p_url, '')) !~ '^https://([^/]*\.)?(localhost|local|internal|lan|home|corp|supabase\.co)(/|:|$)'
     and coalesce(p_url, '') !~ '^https://[0-9.]+(/|:|$)'
$$;

-- Owner: set (or replace) the URL. Returns the signing secret once.
create function public.set_seller_webhook(p_seller uuid, p_url text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); alphabet text := 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  b bytea; s text := 'whsec_'; i int; v text := btrim(coalesce(p_url, ''));
begin
  if me is null or not private.is_seller_owner(p_seller) then
    raise exception 'OWNER_ONLY' using errcode = 'insufficient_privilege';
  end if;
  if not private.webhook_url_ok(v) then
    raise exception 'URL_NOT_ALLOWED' using errcode = 'check_violation';
  end if;
  b := extensions.gen_random_bytes(32);
  for i in 0..31 loop s := s || substr(alphabet, (get_byte(b, i) % 62) + 1, 1); end loop;
  insert into public.seller_webhooks (seller_id, url, secret, created_by) values (p_seller, v, s, me)
  on conflict (seller_id) do update set url = excluded.url, secret = excluded.secret, active = true,
    created_by = excluded.created_by, created_at = now();
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'webhook.set', 'seller', p_seller::text, jsonb_build_object('url', v));
  return jsonb_build_object('url', v, 'secret', s);
end $$;

create function public.disable_seller_webhook(p_seller uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid());
begin
  if me is null or not private.is_seller_owner(p_seller) then
    raise exception 'OWNER_ONLY' using errcode = 'insufficient_privilege';
  end if;
  update public.seller_webhooks set active = false where seller_id = p_seller;
  update public.webhook_deliveries set status = 'FAILED', last_error = 'Webhook turned off'
  where seller_id = p_seller and status = 'PENDING';
  insert into public.audit_log (actor_id, action, entity_type, entity_id) values (me, 'webhook.disabled', 'seller', p_seller::text);
  return 'ok';
end $$;

-- Every state change of a shop's parcel with an active webhook becomes a delivery.
create function private.parcel_events_webhook() returns trigger
language plpgsql security definer set search_path = '' as $$
declare p record;
begin
  if new.to_state is null then return new; end if;
  select x.seller_id, x.awb into p from public.parcels x
  join public.seller_webhooks w on w.seller_id = x.seller_id and w.active
  where x.id = new.parcel_id;
  if not found then return new; end if;
  insert into public.webhook_deliveries (seller_id, parcel_event_id, payload)
  values (p.seller_id, new.id, jsonb_build_object(
    'type', 'parcel.state_changed', 'created_at', now(),
    'data', jsonb_build_object('awb', p.awb, 'state', new.to_state, 'previous_state', new.from_state,
                               'reason', new.reason_code, 'at', new.occurred_at)))
  on conflict do nothing;
  return new;
end $$;
create trigger parcel_events_webhook after insert on public.parcel_events
  for each row execute function private.parcel_events_webhook();

-- Read pg_net answers, then send what is due. Returns how many were handed over.
create function private.send_due_webhooks() returns int
language plpgsql security definer set search_path = '' as $$
declare r record; d record; body jsonb; t text; sig text; req bigint; sent int := 0;
begin
  for r in
    select x.id, x.attempts, x.handed_over_at, resp.status_code, resp.error_msg, resp.id is not null as answered
    from public.webhook_deliveries x left join net._http_response resp on resp.id = x.request_id
    where x.status = 'PENDING' and x.request_id is not null
    for update of x skip locked
  loop
    if r.answered and r.status_code between 200 and 299 then
      update public.webhook_deliveries set status = 'DELIVERED', delivered_at = now(), last_status = r.status_code,
        last_error = null, request_id = null where id = r.id;
    elsif r.answered or r.handed_over_at < now() - interval '5 minutes' then
      update public.webhook_deliveries set request_id = null, last_status = r.status_code,
        last_error = left(coalesce('HTTP ' || r.status_code::text, r.error_msg, 'no answer'), 300),
        status = case when r.attempts >= 6 then 'FAILED' else 'PENDING' end,
        next_attempt_at = now() + make_interval(mins => power(2, greatest(r.attempts - 1, 0))::int)
      where id = r.id;
    end if;
  end loop;
  for d in
    select x.id, x.payload, x.created_at, w.url, w.secret
    from public.webhook_deliveries x join public.seller_webhooks w on w.seller_id = x.seller_id and w.active
    where x.status = 'PENDING' and x.request_id is null and x.next_attempt_at <= now()
    order by x.next_attempt_at limit 100
    for update of x skip locked
  loop
    body := jsonb_build_object('id', d.id) || d.payload;
    t := extract(epoch from now())::bigint::text;
    sig := encode(extensions.hmac(t || '.' || body::text, d.secret, 'sha256'), 'hex');
    select net.http_post(url := d.url, body := body,
      headers := jsonb_build_object('content-type', 'application/json', 'user-agent', 'Raftaar-Webhooks/1',
        'x-raftaar-signature', 't=' || t || ',v1=' || sig, 'x-raftaar-delivery', d.id::text),
      timeout_milliseconds := 8000) into req;
    update public.webhook_deliveries set request_id = req, handed_over_at = now(), attempts = attempts + 1 where id = d.id;
    sent := sent + 1;
  end loop;
  return sent;
end $$;
select cron.schedule('webhook-sender', '30 seconds', 'select private.send_due_webhooks()');

revoke all on function private.webhook_url_ok(text), private.send_due_webhooks() from public, anon, authenticated;
revoke all on function public.set_seller_webhook(uuid, text), public.disable_seller_webhook(uuid) from public, anon;
grant execute on function public.set_seller_webhook(uuid, text), public.disable_seller_webhook(uuid) to authenticated;
