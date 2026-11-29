-- T-024: control layer — disputes (with payout hold, BR-09), incidents, notification
-- outbox (email first, ADR 0002) and the offline sync inbox (BR-07).

-- ---------------------------------------------------------------------------
-- Disputes
-- ---------------------------------------------------------------------------
create type public.dispute_category as enum ('NOT_DELIVERED', 'DAMAGED', 'COD_SHORT', 'WRONG_ITEM', 'LATE', 'OTHER');
create type public.dispute_status as enum ('OPEN', 'UNDER_REVIEW', 'RESOLVED', 'REJECTED');
create type public.dispute_outcome as enum ('SELLER_COMPENSATED', 'RAFTAAR_NOT_AT_FAULT', 'PARTIAL', 'WITHDRAWN');

create table public.disputes (
  id              uuid primary key default gen_random_uuid(),
  parcel_id       uuid not null references public.parcels (id) on delete restrict,
  raised_by       uuid not null references public.profiles (id),
  category        public.dispute_category not null,
  description     text not null check (length(trim(description)) between 10 and 2000),
  status          public.dispute_status not null default 'OPEN',
  assigned_to     uuid references public.profiles (id),
  outcome         public.dispute_outcome,
  resolution_note text,
  resolved_by     uuid references public.profiles (id),
  resolved_at     timestamptz,
  created_at      timestamptz not null default now(),
  constraint closed_has_outcome check (
    status in ('OPEN', 'UNDER_REVIEW') or (outcome is not null and resolved_at is not null and resolution_note is not null)
  )
);
-- One open dispute per parcel at a time.
create unique index disputes_one_open_per_parcel on public.disputes (parcel_id)
  where status in ('OPEN', 'UNDER_REVIEW');
create index disputes_status_idx on public.disputes (status, created_at);

create table public.dispute_notes (
  id             bigint generated always as identity primary key,
  dispute_id     uuid not null references public.disputes (id) on delete restrict,
  author_id      uuid not null references public.profiles (id),
  note           text not null check (length(trim(note)) between 1 and 2000),
  evidence_path  text,      -- private storage object
  created_at     timestamptz not null default now()
);
create trigger dispute_notes_append_only before update or delete on public.dispute_notes
  for each row execute function private.forbid_update_delete();

create function private.parcel_has_open_dispute(p_parcel uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.disputes
                 where parcel_id = p_parcel and status in ('OPEN', 'UNDER_REVIEW'));
$$;

-- BR-09: a payout cannot include, be approved with, or be paid with a disputed parcel.
create function private.payout_items_dispute_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if private.parcel_has_open_dispute(new.parcel_id) then
    raise exception 'PAYOUT_HELD_BY_DISPUTE: parcel has an open dispute' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger payout_items_dispute_guard before insert on public.payout_items
  for each row execute function private.payout_items_dispute_guard();

create function private.payouts_dispute_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status in ('APPROVED', 'PAID') and exists (
    select 1 from public.payout_items i
    where i.payout_id = new.id and private.parcel_has_open_dispute(i.parcel_id)
  ) then
    raise exception 'PAYOUT_HELD_BY_DISPUTE: an item in this payout has an open dispute'
      using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger payouts_dispute_guard before update of status on public.payouts
  for each row execute function private.payouts_dispute_guard();

create function private.can_act_on_parcel(p_parcel uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.parcels p
    where p.id = p_parcel and (
      p.seller_id in (select private.my_seller_ids())
      or p.origin_node_id in (select private.my_node_ids())
      or p.current_node_id in (select private.my_node_ids())
      or p.destination_node_id in (select private.my_node_ids())
      or private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[])
    )
  );
$$;

create function public.open_dispute(p_parcel uuid, p_category public.dispute_category, p_description text)
returns public.disputes
language plpgsql security definer set search_path = '' as $$
declare
  d public.disputes%rowtype;
begin
  if not private.can_act_on_parcel(p_parcel) then
    raise exception 'NOT_ALLOWED_FOR_THIS_PARCEL' using errcode = 'insufficient_privilege';
  end if;
  if private.parcel_has_open_dispute(p_parcel) then
    raise exception 'DISPUTE_ALREADY_OPEN' using errcode = 'unique_violation';
  end if;
  insert into public.disputes (parcel_id, raised_by, category, description)
  values (p_parcel, (select auth.uid()), p_category, trim(p_description))
  returning * into d;
  insert into public.parcel_events (parcel_id, event_type, actor_id, occurred_at, payload)
  values (p_parcel, 'dispute_opened', (select auth.uid()), now(),
          jsonb_build_object('dispute', d.id, 'category', p_category));
  return d;
end $$;

create function public.add_dispute_note(p_dispute uuid, p_note text, p_evidence_path text default null)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  d public.disputes%rowtype;
  nid bigint;
begin
  select * into d from public.disputes where id = p_dispute;
  if not found or not private.can_act_on_parcel(d.parcel_id) then
    raise exception 'NOT_ALLOWED_FOR_THIS_DISPUTE' using errcode = 'insufficient_privilege';
  end if;
  if d.status not in ('OPEN', 'UNDER_REVIEW') then
    raise exception 'DISPUTE_CLOSED' using errcode = 'check_violation';
  end if;
  insert into public.dispute_notes (dispute_id, author_id, note, evidence_path)
  values (d.id, (select auth.uid()), trim(p_note), p_evidence_path)
  returning id into nid;
  return nid;
end $$;

create function public.resolve_dispute(p_dispute uuid, p_outcome public.dispute_outcome, p_note text)
returns public.disputes
language plpgsql security definer set search_path = '' as $$
declare
  d public.disputes%rowtype;
begin
  if not private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[]) then
    raise exception 'ADMIN_OR_FINANCE_ONLY' using errcode = 'insufficient_privilege';
  end if;
  update public.disputes
  set status = case when p_outcome = 'RAFTAAR_NOT_AT_FAULT' then 'REJECTED'::public.dispute_status
                    else 'RESOLVED'::public.dispute_status end,
      outcome = p_outcome, resolution_note = trim(p_note),
      resolved_by = (select auth.uid()), resolved_at = now()
  where id = p_dispute and status in ('OPEN', 'UNDER_REVIEW')
  returning * into d;
  if not found then raise exception 'DISPUTE_NOT_OPEN' using errcode = 'check_violation'; end if;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values ((select auth.uid()), 'dispute_resolved', 'dispute', d.id::text,
          jsonb_build_object('outcome', p_outcome, 'note', d.resolution_note));
  return d;
end $$;

-- ---------------------------------------------------------------------------
-- Incidents (loss, damage, accident, theft, cash shortage)
-- ---------------------------------------------------------------------------
create type public.incident_kind as enum ('LOST', 'DAMAGED', 'ACCIDENT', 'THEFT', 'COD_SHORTAGE', 'OTHER');
create type public.incident_status as enum ('OPEN', 'INVESTIGATING', 'CLOSED');

create table public.incidents (
  id           uuid primary key default gen_random_uuid(),
  kind         public.incident_kind not null,
  severity     smallint not null check (severity between 1 and 4),  -- 1 low .. 4 critical
  node_id      uuid references public.nodes (id),
  parcel_id    uuid references public.parcels (id),
  rider_id     uuid references public.riders (profile_id),
  description  text not null check (length(trim(description)) between 10 and 2000),
  status       public.incident_status not null default 'OPEN',
  reported_by  uuid not null references public.profiles (id),
  closed_by    uuid references public.profiles (id),
  closed_at    timestamptz,
  closing_note text,
  created_at   timestamptz not null default now(),
  constraint closed_has_note check (status <> 'CLOSED' or (closed_at is not null and closing_note is not null))
);
create index incidents_open_idx on public.incidents (node_id, created_at) where status <> 'CLOSED';

create function public.report_incident(
  p_kind public.incident_kind, p_severity smallint, p_description text,
  p_node uuid default null, p_parcel uuid default null
) returns public.incidents
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  i public.incidents%rowtype;
  is_rider boolean;
begin
  select exists (select 1 from public.riders where profile_id = me and active) into is_rider;
  if not (is_rider or private.works_at(p_node)
          or private.has_any_role(array['super_admin', 'admin']::public.app_role[])) then
    raise exception 'STAFF_OR_RIDER_ONLY' using errcode = 'insufficient_privilege';
  end if;
  insert into public.incidents (kind, severity, node_id, parcel_id, rider_id, description, reported_by)
  values (p_kind, p_severity, p_node, p_parcel, case when is_rider then me end, trim(p_description), me)
  returning * into i;
  return i;
end $$;

-- ---------------------------------------------------------------------------
-- Notification outbox. Rows are written here by triggers; an Edge Function
-- (T-069) sends them, honours quiet hours and marks them SENT or FAILED.
-- Release 1 sends EMAIL only; other channels exist so templates need no rework later.
-- ---------------------------------------------------------------------------
create type public.notify_channel as enum ('EMAIL', 'PUSH', 'IN_APP', 'SMS', 'WHATSAPP');
create type public.notify_status as enum ('PENDING', 'SENT', 'FAILED', 'SKIPPED');

create table public.notifications (
  id             bigint generated always as identity primary key,
  channel        public.notify_channel not null,
  recipient_id   uuid references public.profiles (id),
  recipient_email text check (recipient_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  template       text not null check (template ~ '^[a-z_]{3,60}$'),
  locale         text not null default 'ur' check (locale in ('en', 'ur', 'ar', 'bn', 'ms')),
  payload        jsonb not null default '{}'::jsonb,
  dedupe_key     text not null unique,
  status         public.notify_status not null default 'PENDING',
  attempts       smallint not null default 0,
  last_error     text,
  send_after     timestamptz not null default now(),
  sent_at        timestamptz,
  created_at     timestamptz not null default now(),
  constraint has_recipient check (recipient_id is not null or recipient_email is not null)
);
create index notifications_pending_idx on public.notifications (send_after) where status = 'PENDING';

-- Buyer emails on the parcel milestones that matter to them.
create function private.parcels_enqueue_notifications() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  tmpl text;
begin
  tmpl := case new.state
    when 'OUT_FOR_DELIVERY' then 'parcel_out_for_delivery'
    when 'DELIVERED'        then 'parcel_delivered'
    when 'ATTEMPT_FAILED'   then 'parcel_attempt_failed'
    when 'RTO_INITIATED'    then 'parcel_returning'
    else null end;
  if tmpl is null or new.receiver_email is null then
    return null;
  end if;
  insert into public.notifications (channel, recipient_email, template, payload, dedupe_key)
  values ('EMAIL', new.receiver_email, tmpl,
          jsonb_build_object('awb', new.awb, 'attempt', new.attempts),
          tmpl || ':' || new.id::text || ':' || new.attempts::text)
  on conflict (dedupe_key) do nothing;
  return null;
end $$;

create trigger parcels_enqueue_notifications after update of state on public.parcels
  for each row when (old.state is distinct from new.state)
  execute function private.parcels_enqueue_notifications();

-- ---------------------------------------------------------------------------
-- Offline sync inbox (BR-07: offline events are never lost or applied twice).
-- The rider app sends its outbox here; each event is stored once by its
-- client-generated id; a worker applies it and records the result.
-- ---------------------------------------------------------------------------
create type public.sync_status as enum ('RECEIVED', 'APPLIED', 'REJECTED', 'CONFLICT');

create table public.sync_inbox (
  id                 bigint generated always as identity primary key,
  client_event_id    uuid not null unique,
  device_id          text not null check (length(device_id) between 6 and 100),
  actor_id           uuid not null references public.profiles (id),
  event_type         text not null check (event_type ~ '^[a-z_]{3,40}$'),
  payload            jsonb not null,
  client_created_at  timestamptz not null,
  received_at        timestamptz not null default now(),
  status             public.sync_status not null default 'RECEIVED',
  result             jsonb,
  processed_at       timestamptz
);
create index sync_inbox_pending_idx on public.sync_inbox (received_at) where status = 'RECEIVED';

-- Payload is fixed once received; only the worker's status fields may change.
create function private.sync_inbox_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'sync_inbox rows are never deleted' using errcode = 'insufficient_privilege';
  end if;
  if new.client_event_id <> old.client_event_id or new.payload <> old.payload
     or new.event_type <> old.event_type or new.actor_id <> old.actor_id
     or new.client_created_at <> old.client_created_at then
    raise exception 'sync_inbox event content is immutable' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;
create trigger sync_inbox_guard before update or delete on public.sync_inbox
  for each row execute function private.sync_inbox_guard();

-- events: [{"client_event_id": uuid, "event_type": text, "payload": {}, "client_created_at": ts}]
create function public.submit_offline_events(p_device_id text, p_events jsonb)
returns table (client_event_id uuid, status public.sync_status, duplicate boolean)
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  e jsonb;
  cid uuid;
  n int;
begin
  if me is null then raise exception 'NOT_SIGNED_IN' using errcode = 'insufficient_privilege'; end if;
  if jsonb_array_length(p_events) > 500 then
    raise exception 'TOO_MANY_EVENTS: send at most 500 per batch' using errcode = 'check_violation';
  end if;
  for e in select * from jsonb_array_elements(p_events) loop
    cid := (e ->> 'client_event_id')::uuid;
    insert into public.sync_inbox (client_event_id, device_id, actor_id, event_type, payload, client_created_at)
    values (cid, p_device_id, me, e ->> 'event_type', coalesce(e -> 'payload', '{}'::jsonb),
            (e ->> 'client_created_at')::timestamptz)
    on conflict on constraint sync_inbox_client_event_id_key do nothing;
    get diagnostics n = row_count;
    return query select s.client_event_id, s.status, n = 0
                 from public.sync_inbox s where s.client_event_id = cid and s.actor_id = me;
  end loop;
end $$;

revoke all on function public.open_dispute(uuid, public.dispute_category, text),
  public.add_dispute_note(uuid, text, text), public.resolve_dispute(uuid, public.dispute_outcome, text),
  public.report_incident(public.incident_kind, smallint, text, uuid, uuid),
  public.submit_offline_events(text, jsonb) from public, anon;
grant execute on function public.open_dispute(uuid, public.dispute_category, text),
  public.add_dispute_note(uuid, text, text), public.resolve_dispute(uuid, public.dispute_outcome, text),
  public.report_incident(public.incident_kind, smallint, text, uuid, uuid),
  public.submit_offline_events(text, jsonb) to authenticated;
revoke all on function private.parcel_has_open_dispute(uuid), private.can_act_on_parcel(uuid) from public, anon;
grant execute on function private.parcel_has_open_dispute(uuid), private.can_act_on_parcel(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.disputes      enable row level security;
alter table public.dispute_notes enable row level security;
alter table public.incidents     enable row level security;
alter table public.notifications enable row level security;
alter table public.sync_inbox    enable row level security;

grant select on public.disputes, public.dispute_notes, public.incidents, public.notifications,
  public.sync_inbox to authenticated;

create policy disputes_read on public.disputes for select to authenticated
  using ((select private.can_act_on_parcel(parcel_id)));
create policy dispute_notes_read on public.dispute_notes for select to authenticated
  using (dispute_id in (select d.id from public.disputes d));
create policy incidents_read on public.incidents for select to authenticated using (
  reported_by = (select auth.uid()) or node_id in (select private.my_node_ids())
  or (select private.is_admin())
);
create policy notifications_read on public.notifications for select to authenticated using (
  recipient_id = (select auth.uid()) or (select private.is_admin())
);
create policy sync_inbox_read on public.sync_inbox for select to authenticated using (
  actor_id = (select auth.uid()) or (select private.is_admin())
);
