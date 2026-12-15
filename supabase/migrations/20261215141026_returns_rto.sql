-- T-136 (FL-17): returns to seller. Uses the existing state machine only:
--   IN_HUB / DEST_HUB / ATTEMPT_FAILED / ON_HOLD  -> RTO_INITIATED  (start_return, with a reason)
--   RTO_INITIATED -> RTO_DELIVERED                                   (hand_over_return_batch)
-- Returns are grouped per seller into a batch and handed back within 48 hours (SLA rule in
-- packages/domain/src/rto.ts). No money postings change here (ADR 0023).

create sequence private.rto_batch_seq;

create table public.rto_batches (
  id            uuid primary key default gen_random_uuid(),
  code          text not null unique,
  node_id       uuid not null references public.nodes (id),
  seller_id     uuid not null references public.sellers (id),
  status        text not null default 'OPEN' check (status in ('OPEN', 'HANDED_OVER')),
  received_by   text check (received_by is null or length(trim(received_by)) between 2 and 80),
  received_at   timestamptz,
  created_by    uuid references public.profiles (id),
  created_at    timestamptz not null default now(),
  check ((status = 'HANDED_OVER') = (received_at is not null))
);

create table public.rto_batch_parcels (
  batch_id   uuid not null references public.rto_batches (id) on delete restrict,
  parcel_id  uuid not null unique references public.parcels (id) on delete restrict,
  primary key (batch_id, parcel_id)
);

alter table public.rto_batches enable row level security;
alter table public.rto_batch_parcels enable row level security;
grant select on public.rto_batches, public.rto_batch_parcels to authenticated;
create policy rto_batches_read on public.rto_batches for select to authenticated using (
  node_id in (select private.my_node_ids()) or (select private.is_admin())
);
create policy rto_batch_parcels_read on public.rto_batch_parcels for select to authenticated using (
  batch_id in (select b.id from public.rto_batches b)
);

-- Hub staff start a return for a parcel at their hub.
create function public.start_return(p_node uuid, p_awb text, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  p public.parcels%rowtype;
begin
  if not private.works_at(p_node) then
    raise exception 'NOT_STAFF_AT_THIS_NODE' using errcode = 'insufficient_privilege';
  end if;
  if p_reason is null or p_reason not in
     ('ATTEMPTS_EXHAUSTED', 'REFUSED', 'SELLER_REQUEST', 'BAD_ADDRESS', 'DAMAGED_PACKING', 'OTHER') then
    raise exception 'RTO_REASON' using errcode = 'check_violation';
  end if;
  select * into p from public.parcels where awb = upper(trim(p_awb)) for update;
  if not found then raise exception 'AWB_NOT_FOUND' using errcode = 'no_data_found'; end if;
  if p.state not in ('IN_HUB', 'DEST_HUB', 'ATTEMPT_FAILED', 'ON_HOLD') then
    raise exception 'NOT_RETURNABLE:%', p.state using errcode = 'check_violation';
  end if;
  if p.current_node_id is distinct from p_node and not (
       p.state = 'ATTEMPT_FAILED' and exists (
         select 1 from public.riders r where r.profile_id = p.assigned_rider_id and r.home_node_id = p_node)) then
    raise exception 'PARCEL_NOT_IN_THIS_HUB' using errcode = 'check_violation';
  end if;
  update public.parcels set state = 'RTO_INITIATED', current_node_id = p_node where id = p.id;
  insert into public.parcel_events (parcel_id, event_type, from_state, to_state, node_id, actor_id, reason_code, occurred_at)
  values (p.id, 'rto_started', p.state, 'RTO_INITIATED', p_node, (select auth.uid()), p_reason, now());
end $$;

-- Returns waiting at a hub, with when they started and their batch (if any).
create function public.hub_returns(p_node uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.can_work_node(p_node) then
    raise exception 'NOT_STAFF_AT_THIS_NODE' using errcode = 'insufficient_privilege';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'awb', p.awb,
      'seller_id', p.seller_id,
      'seller', s.business_name,
      'reason', ev.reason_code,
      'started_at', coalesce(ev.recorded_at, p.updated_at),
      'batch', b.code) order by coalesce(ev.recorded_at, p.updated_at))
    from public.parcels p
    join public.sellers s on s.id = p.seller_id
    left join lateral (
      select e.reason_code, e.recorded_at from public.parcel_events e
      where e.parcel_id = p.id and e.event_type = 'rto_started'
      order by e.recorded_at desc limit 1) ev on true
    left join public.rto_batch_parcels bp on bp.parcel_id = p.id
    left join public.rto_batches b on b.id = bp.batch_id
    where p.state = 'RTO_INITIATED' and p.current_node_id = p_node), '[]'::jsonb);
end $$;

-- Put all of one seller's unbatched returns at this hub into a new batch.
create function public.batch_returns(p_node uuid, p_seller uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  b_id uuid;
  b_code text;
  n int;
begin
  if not private.works_at(p_node) then
    raise exception 'NOT_STAFF_AT_THIS_NODE' using errcode = 'insufficient_privilege';
  end if;
  insert into public.rto_batches (code, node_id, seller_id, created_by)
  values ('RT-' || (select code from public.nodes where id = p_node) || '-'
            || lpad(nextval('private.rto_batch_seq')::text, 6, '0'),
          p_node, p_seller, (select auth.uid()))
  returning id, code into b_id, b_code;
  insert into public.rto_batch_parcels (batch_id, parcel_id)
  select b_id, p.id from public.parcels p
  where p.state = 'RTO_INITIATED' and p.current_node_id = p_node and p.seller_id = p_seller
    and not exists (select 1 from public.rto_batch_parcels x where x.parcel_id = p.id);
  get diagnostics n = row_count;
  if n = 0 then raise exception 'NOTHING_TO_BATCH' using errcode = 'check_violation'; end if;
  return b_code;
end $$;

-- Seller (or their person) takes the batch: every parcel becomes RTO_DELIVERED.
create function public.hand_over_return_batch(p_batch uuid, p_received_by text) returns int
language plpgsql security definer set search_path = '' as $$
declare
  b public.rto_batches%rowtype;
  p record;
  n int := 0;
begin
  select * into b from public.rto_batches where id = p_batch for update;
  if not found then raise exception 'BATCH_NOT_FOUND' using errcode = 'no_data_found'; end if;
  if not private.works_at(b.node_id) then
    raise exception 'NOT_STAFF_AT_THIS_NODE' using errcode = 'insufficient_privilege';
  end if;
  if b.status <> 'OPEN' then raise exception 'BATCH_ALREADY_HANDED_OVER' using errcode = 'check_violation'; end if;
  if p_received_by is null or length(trim(p_received_by)) not between 2 and 80 then
    raise exception 'RECEIVER_NAME' using errcode = 'check_violation';
  end if;
  for p in
    select pc.id, pc.state from public.rto_batch_parcels bp join public.parcels pc on pc.id = bp.parcel_id
    where bp.batch_id = b.id for update of pc
  loop
    if p.state = 'RTO_INITIATED' then
      update public.parcels set state = 'RTO_DELIVERED' where id = p.id;
      insert into public.parcel_events (parcel_id, event_type, from_state, to_state, node_id, actor_id, occurred_at)
      values (p.id, 'rto_delivered', 'RTO_INITIATED', 'RTO_DELIVERED', b.node_id, (select auth.uid()), now());
      n := n + 1;
    end if;
  end loop;
  update public.rto_batches set status = 'HANDED_OVER', received_by = trim(p_received_by), received_at = now()
  where id = b.id;
  return n;
end $$;

revoke all on function public.start_return(uuid, text, text), public.hub_returns(uuid),
  public.batch_returns(uuid, uuid), public.hand_over_return_batch(uuid, text) from public, anon;
grant execute on function public.start_return(uuid, text, text), public.hub_returns(uuid),
  public.batch_returns(uuid, uuid), public.hand_over_return_batch(uuid, text) to authenticated;
