-- T-306 (FL-31): truck and van load board. ADR 0035.
-- Origin hub staff post a draft manifest as a load. Verified carriers (operators with an ACTIVE
-- PER_TRIP carrier contract on that corridor, approved by two people under ADR 0034) see open
-- loads on a personal link and bid a price and arrival time. One bid wins; the award ties the
-- manifest to the winner's contract at the bid price through the existing set_manifest_carrier
-- rules, so the carrier is paid by the unchanged carrier-payables flow when the manifest ARRIVES.
-- Founder decisions (23-24 Dec 2026): all active corridors; Raftaar loads only; pay through any
-- bank or wallet (payment rail is outside this schema); withholding on carriers awaits the tax adviser.

create table public.board_links (
  operator_id      uuid primary key references public.transport_operators (id),
  token_hash       text not null unique,
  issued_by        uuid not null references public.profiles (id),
  issued_at        timestamptz not null default now(),
  revoked_at       timestamptz,
  no_shows         int not null default 0 check (no_shows >= 0),
  suspended_until  timestamptz
);
alter table public.board_links enable row level security;
create policy board_links_admin_read on public.board_links for select to authenticated
  using ((select private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[])));
grant select on public.board_links to authenticated;

create table public.freight_loads (
  id             uuid primary key default gen_random_uuid(),
  manifest_id    uuid not null unique references public.manifests (id),
  corridor_id    uuid not null references public.corridors (id),
  crates         int not null check (crates >= 0),
  pickup_after   timestamptz not null,
  arrive_by      timestamptz not null,
  bid_deadline   timestamptz not null,
  ceiling_minor  bigint not null check (ceiling_minor between 100 and 100000000),
  status         text not null default 'OPEN' check (status in ('OPEN', 'AWARDED', 'CANCELLED')),
  posted_by      uuid not null references public.profiles (id),
  posted_at      timestamptz not null default now(),
  awarded_bid_id uuid,
  awarded_by     uuid references public.profiles (id),
  awarded_at     timestamptz,
  check (arrive_by > pickup_after and bid_deadline <= pickup_after)
);
create index freight_loads_open_idx on public.freight_loads (corridor_id) where status = 'OPEN';

create table public.freight_bids (
  id           uuid primary key default gen_random_uuid(),
  load_id      uuid not null references public.freight_loads (id),
  operator_id  uuid not null references public.transport_operators (id),
  contract_id  uuid not null references public.carrier_contracts (id),
  price_minor  bigint not null check (price_minor >= 100),
  arrive_eta   timestamptz not null,
  status       text not null default 'SUBMITTED' check (status in ('SUBMITTED', 'ACCEPTED', 'LOST')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (load_id, operator_id)
);
-- One load can never have two winners.
create unique index freight_bids_one_winner on public.freight_bids (load_id) where status = 'ACCEPTED';
alter table public.freight_loads add constraint freight_loads_awarded_bid_fk
  foreign key (awarded_bid_id) references public.freight_bids (id);

alter table public.freight_loads enable row level security;
alter table public.freight_bids enable row level security;
create policy freight_loads_staff_read on public.freight_loads for select to authenticated using (
  (select private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[]))
  or exists (select 1 from public.corridors c where c.id = corridor_id
             and (private.works_at(c.origin_node_id) or private.works_at(c.destination_node_id))));
create policy freight_bids_staff_read on public.freight_bids for select to authenticated using (
  load_id in (select id from public.freight_loads));
grant select on public.freight_loads, public.freight_bids to authenticated;

-- The operator's usable PER_TRIP contract on a corridor today, if any.
create function private.board_contract(p_operator uuid, p_corridor uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select c.id from public.carrier_contracts c
  where c.operator_id = p_operator and c.type = 'PER_TRIP' and c.status = 'ACTIVE'
    and (c.corridor_id is null or c.corridor_id = p_corridor)
    and current_date >= c.valid_from and (c.valid_to is null or current_date <= c.valid_to)
  order by c.corridor_id nulls last, c.valid_from desc limit 1
$$;
revoke all on function private.board_contract(uuid, uuid) from public;

-- Operator behind a board link, if the link is valid and not suspended.
create function private.board_operator(p_token text) returns public.transport_operators
language plpgsql stable security definer set search_path = '' as $$
declare l public.board_links; o public.transport_operators;
begin
  select * into l from public.board_links
  where token_hash = private.identity_hash('board_link', coalesce(p_token, '')) and revoked_at is null;
  if not found then return null; end if;
  select * into o from public.transport_operators where id = l.operator_id and active;
  return o;
end $$;
revoke all on function private.board_operator(text) from public;

-- Admin: issue (or reissue) an operator's personal board link. Returns the token once.
create function public.issue_board_link(p_operator uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare tok text := translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/', '-_');
begin
  if not private.has_any_role(array['super_admin', 'admin']::public.app_role[]) then
    raise exception 'ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.transport_operators where id = p_operator and active) then return 'not_found'; end if;
  insert into public.board_links (operator_id, token_hash, issued_by)
  values (p_operator, private.identity_hash('board_link', tok), (select auth.uid()))
  on conflict (operator_id) do update set token_hash = excluded.token_hash, issued_by = excluded.issued_by,
    issued_at = now(), revoked_at = null;
  insert into public.audit_log (actor_id, action, entity_type, entity_id)
  values ((select auth.uid()), 'board.link_issued', 'transport_operator', p_operator::text);
  return tok;
end $$;

create function public.revoke_board_link(p_operator uuid) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_any_role(array['super_admin', 'admin']::public.app_role[]) then
    raise exception 'ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  update public.board_links set revoked_at = now() where operator_id = p_operator and revoked_at is null;
  if not found then return 'not_found'; end if;
  insert into public.audit_log (actor_id, action, entity_type, entity_id)
  values ((select auth.uid()), 'board.link_revoked', 'transport_operator', p_operator::text);
  return 'ok';
end $$;

-- Origin hub staff post a draft manifest as a load.
create function public.post_freight_load(p_manifest uuid, p_ceiling_minor bigint, p_pickup_after timestamptz,
  p_arrive_by timestamptz, p_bid_deadline timestamptz) returns text
language plpgsql security definer set search_path = '' as $$
declare m public.manifests; co public.corridors; v_crates int;
begin
  select * into m from public.manifests where id = p_manifest for update;
  if not found then return 'not_found'; end if;
  select * into co from public.corridors where id = m.corridor_id;
  if not private.works_at(co.origin_node_id) then
    raise exception 'NOT_YOUR_HUB' using errcode = 'insufficient_privilege';
  end if;
  if not co.active then return 'corridor_inactive'; end if;
  if m.status <> 'DRAFT' or m.carrier_contract_id is not null then return 'manifest_taken'; end if;
  if exists (select 1 from public.freight_loads where manifest_id = m.id) then return 'already_posted'; end if;
  if p_ceiling_minor is null or p_ceiling_minor < 100 or p_ceiling_minor > 100000000 then return 'ceiling'; end if;
  if p_bid_deadline is null or p_pickup_after is null or p_arrive_by is null
     or p_bid_deadline <= now() or p_bid_deadline > p_pickup_after or p_arrive_by <= p_pickup_after then
    return 'times';
  end if;
  select count(*) into v_crates from public.manifest_crates where manifest_id = m.id;
  insert into public.freight_loads (manifest_id, corridor_id, crates, pickup_after, arrive_by, bid_deadline, ceiling_minor, posted_by)
  values (m.id, m.corridor_id, v_crates, p_pickup_after, p_arrive_by, p_bid_deadline, p_ceiling_minor, (select auth.uid()));
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values ((select auth.uid()), 'board.load_posted', 'manifest', m.id::text, jsonb_build_object('ceiling_minor', p_ceiling_minor));
  return 'ok';
end $$;

-- Carrier view: open loads the operator can bid on, and their own bid. No parcel or customer data.
create function public.board_view(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare o public.transport_operators; l public.board_links;
begin
  o := private.board_operator(p_token);
  if o.id is null then return jsonb_build_object('result', 'invalid'); end if;
  select * into l from public.board_links where operator_id = o.id;
  return jsonb_build_object('result', 'ok', 'operator', o.name,
    'suspended_until', case when l.suspended_until > now() then l.suspended_until end,
    'loads', coalesce((select jsonb_agg(jsonb_build_object(
        'id', f.id, 'from', oc.name, 'to', dc.name, 'crates', f.crates, 'pickup_after', f.pickup_after,
        'arrive_by', f.arrive_by, 'bid_deadline', f.bid_deadline, 'ceiling_minor', f.ceiling_minor,
        'my_bid', (select jsonb_build_object('price_minor', b.price_minor, 'arrive_eta', b.arrive_eta, 'status', b.status)
                   from public.freight_bids b where b.load_id = f.id and b.operator_id = o.id))
        order by f.pickup_after)
      from public.freight_loads f join public.corridors co on co.id = f.corridor_id
      join public.nodes onode on onode.id = co.origin_node_id join public.cities oc on oc.id = onode.city_id
      join public.nodes dnode on dnode.id = co.destination_node_id join public.cities dc on dc.id = dnode.city_id
      where (f.status = 'OPEN' and f.bid_deadline > now() and private.board_contract(o.id, f.corridor_id) is not null)
         or exists (select 1 from public.freight_bids b where b.load_id = f.id and b.operator_id = o.id
                    and f.posted_at > now() - interval '14 days')), '[]'::jsonb));
end $$;

-- Carrier: place or change a bid until the deadline.
create function public.submit_freight_bid(p_token text, p_load uuid, p_price_minor bigint, p_arrive_eta timestamptz)
returns text language plpgsql security definer set search_path = '' as $$
declare o public.transport_operators; l public.board_links; f public.freight_loads; v_contract uuid;
begin
  o := private.board_operator(p_token);
  if o.id is null then return 'invalid'; end if;
  select * into l from public.board_links where operator_id = o.id;
  if l.suspended_until > now() then return 'suspended'; end if;
  select * into f from public.freight_loads where id = p_load for update;
  if not found or f.status <> 'OPEN' then return 'closed'; end if;
  if f.bid_deadline <= now() then return 'deadline'; end if;
  v_contract := private.board_contract(o.id, f.corridor_id);
  if v_contract is null then return 'no_contract'; end if;
  if p_price_minor is null or p_price_minor < 100 or p_price_minor > f.ceiling_minor then return 'price'; end if;
  if p_arrive_eta is null or p_arrive_eta <= f.pickup_after or p_arrive_eta > f.arrive_by then return 'eta'; end if;
  insert into public.freight_bids (load_id, operator_id, contract_id, price_minor, arrive_eta)
  values (f.id, o.id, v_contract, p_price_minor, p_arrive_eta)
  on conflict (load_id, operator_id) do update set price_minor = excluded.price_minor,
    arrive_eta = excluded.arrive_eta, contract_id = excluded.contract_id, status = 'SUBMITTED', updated_at = now();
  return 'ok';
end $$;

-- Origin hub staff award the load: lowest price, then the earlier arrival, then the earlier bid.
-- The manifest is tied to the winner's contract at the bid price by set_manifest_carrier.
create function public.award_freight_load(p_load uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare f public.freight_loads; co public.corridors; b public.freight_bids; r text;
begin
  select * into f from public.freight_loads where id = p_load for update;
  if not found then return 'not_found'; end if;
  select * into co from public.corridors where id = f.corridor_id;
  if not private.works_at(co.origin_node_id) then
    raise exception 'NOT_YOUR_HUB' using errcode = 'insufficient_privilege';
  end if;
  if f.status <> 'OPEN' then return 'closed'; end if;
  select bd.* into b from public.freight_bids bd
  left join public.board_links bl on bl.operator_id = bd.operator_id
  where bd.load_id = f.id and bd.status = 'SUBMITTED'
    and private.board_contract(bd.operator_id, f.corridor_id) = bd.contract_id
    and coalesce(bl.suspended_until, '-infinity') <= now() and bl.revoked_at is null
  order by bd.price_minor, bd.arrive_eta, bd.updated_at limit 1;
  if not found then return 'no_bids'; end if;
  r := public.set_manifest_carrier(f.manifest_id, b.contract_id, b.price_minor);
  if r <> 'ok' then return r; end if;
  update public.freight_bids set status = case when id = b.id then 'ACCEPTED' else 'LOST' end, updated_at = now()
  where load_id = f.id and status = 'SUBMITTED';
  update public.freight_loads set status = 'AWARDED', awarded_bid_id = b.id, awarded_by = (select auth.uid()), awarded_at = now()
  where id = f.id;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values ((select auth.uid()), 'board.load_awarded', 'manifest', f.manifest_id::text,
    jsonb_build_object('operator_id', b.operator_id, 'price_minor', b.price_minor));
  return 'ok';
end $$;

create function public.cancel_freight_load(p_load uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare f public.freight_loads; co public.corridors;
begin
  select * into f from public.freight_loads where id = p_load for update;
  if not found then return 'not_found'; end if;
  select * into co from public.corridors where id = f.corridor_id;
  if not private.works_at(co.origin_node_id) then
    raise exception 'NOT_YOUR_HUB' using errcode = 'insufficient_privilege';
  end if;
  if f.status <> 'OPEN' then return 'closed'; end if;
  update public.freight_loads set status = 'CANCELLED' where id = f.id;
  update public.freight_bids set status = 'LOST', updated_at = now() where load_id = f.id and status = 'SUBMITTED';
  insert into public.audit_log (actor_id, action, entity_type, entity_id)
  values ((select auth.uid()), 'board.load_cancelled', 'manifest', f.manifest_id::text);
  return 'ok';
end $$;

-- The winner did not turn up: free the manifest, reopen the load for 2 hours, count a no-show.
-- Two no-shows suspend the operator from bidding for 30 days.
create function public.record_board_no_show(p_load uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare f public.freight_loads; co public.corridors; b public.freight_bids; m public.manifests; n int;
begin
  select * into f from public.freight_loads where id = p_load for update;
  if not found then return 'not_found'; end if;
  select * into co from public.corridors where id = f.corridor_id;
  if not private.works_at(co.origin_node_id) then
    raise exception 'NOT_YOUR_HUB' using errcode = 'insufficient_privilege';
  end if;
  if f.status <> 'AWARDED' then return 'not_awarded'; end if;
  select * into m from public.manifests where id = f.manifest_id for update;
  if m.status <> 'DRAFT' then return 'manifest_locked'; end if;
  select * into b from public.freight_bids where id = f.awarded_bid_id;
  update public.manifests set carrier_contract_id = null, trip_amount_minor = null where id = m.id;
  update public.freight_bids set status = 'LOST', updated_at = now() where id = b.id;
  update public.freight_loads set status = 'OPEN', awarded_bid_id = null, awarded_by = null, awarded_at = null,
    bid_deadline = least(now() + interval '2 hours', pickup_after)
  where id = f.id;
  update public.board_links set no_shows = no_shows + 1,
    suspended_until = case when no_shows + 1 >= 2 then now() + interval '30 days' else suspended_until end
  where operator_id = b.operator_id returning no_shows into n;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values ((select auth.uid()), 'board.no_show', 'transport_operator', b.operator_id::text, jsonb_build_object('no_shows', n));
  return 'ok';
end $$;

revoke all on function public.issue_board_link(uuid), public.revoke_board_link(uuid),
  public.post_freight_load(uuid, bigint, timestamptz, timestamptz, timestamptz), public.award_freight_load(uuid),
  public.cancel_freight_load(uuid), public.record_board_no_show(uuid) from public, anon;
grant execute on function public.issue_board_link(uuid), public.revoke_board_link(uuid),
  public.post_freight_load(uuid, bigint, timestamptz, timestamptz, timestamptz), public.award_freight_load(uuid),
  public.cancel_freight_load(uuid), public.record_board_no_show(uuid) to authenticated;
revoke all on function public.board_view(text), public.submit_freight_bid(text, uuid, bigint, timestamptz) from public;
grant execute on function public.board_view(text), public.submit_freight_bid(text, uuid, bigint, timestamptz) to anon, authenticated;
