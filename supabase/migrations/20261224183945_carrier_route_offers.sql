-- T-300 slice 2 (ADR 0042): community carrier route offers with numbered tamper bags. No payout.
--
-- A hub posts an offer: from hub, to hub, travel date, max weight and 1-10 sealed tamper bags
-- (unique bag numbers). Approved community carriers whose usual route matches (either direction)
-- see open offers and accept one; first come, one carrier per offer. The origin hub hands over by
-- scanning every bag (all must match, otherwise nothing leaves). The destination hub receives by
-- scanning; a missing or unexpected bag opens a hub incident.
--
-- Parcels inside the bags do not change status here: the parcel state machine, money and
-- proof-of-delivery rules are untouched. Moving parcels IN_TRANSIT/DEST_HUB through a carrier
-- trip and paying the carrier are later slices (ADR 0042).

create table public.carrier_route_offers (
  id                  uuid primary key default gen_random_uuid(),
  code                text not null unique,
  origin_node_id      uuid not null references public.nodes (id) on delete restrict,
  destination_node_id uuid not null references public.nodes (id) on delete restrict,
  travel_date         date not null,
  max_weight_kg       numeric(4, 1) not null check (max_weight_kg > 0 and max_weight_kg <= 25),
  status              text not null default 'OPEN'
                        check (status in ('OPEN', 'ACCEPTED', 'HANDED_OVER', 'RECEIVED', 'CANCELLED')),
  carrier_id          uuid references public.profiles (id) on delete restrict,
  accepted_at         timestamptz,
  handed_over_by      uuid references public.profiles (id),
  handed_over_at      timestamptz,
  received_by         uuid references public.profiles (id),
  received_at         timestamptz,
  all_bags_received   boolean,
  cancelled_by        uuid references public.profiles (id),
  cancelled_at        timestamptz,
  created_by          uuid not null references public.profiles (id),
  created_at          timestamptz not null default now(),
  check (origin_node_id <> destination_node_id),
  constraint accepted_has_carrier check (status in ('OPEN', 'CANCELLED') or carrier_id is not null)
);
create index carrier_route_offers_origin_idx on public.carrier_route_offers (origin_node_id, status);
create index carrier_route_offers_dest_idx on public.carrier_route_offers (destination_node_id, status);
create index carrier_route_offers_carrier_idx on public.carrier_route_offers (carrier_id) where carrier_id is not null;

create table public.carrier_offer_bags (
  offer_id    uuid not null references public.carrier_route_offers (id) on delete restrict,
  bag_id      text not null unique check (bag_id ~ '^[A-Z0-9-]{4,30}$'),
  handed_over boolean not null default false,
  received    boolean not null default false,
  primary key (offer_id, bag_id)
);

create sequence private.route_offer_seq;

-- Row security on with no policy: reached only through the functions below.
alter table public.carrier_route_offers enable row level security;
alter table public.carrier_offer_bags enable row level security;
revoke all on public.carrier_route_offers, public.carrier_offer_bags from anon, authenticated;

-- The caller's approved community-carrier route as hub nodes, or nothing.
create function private.my_carrier_route()
returns table (from_node uuid, to_node uuid, days smallint[])
language sql stable security definer set search_path = '' as $$
  select private.delivery_node_for_city(a.from_city_id), private.delivery_node_for_city(a.to_city_id),
         a.travel_days
  from public.community_carrier_applications a
  where a.profile_id = (select auth.uid()) and a.status = 'APPROVED'
    and exists (select 1 from public.role_assignments ra
                where ra.profile_id = a.profile_id and ra.role = 'community_carrier'
                  and ra.revoked_at is null)
$$;

-- Hub posts an offer with its bag numbers.
create function public.create_route_offer(
  p_origin uuid, p_destination uuid, p_date date, p_max_kg numeric, p_bags text[]
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  bags text[];
  o public.carrier_route_offers;
  oc text;
begin
  if not private.works_at(p_origin) then
    raise exception 'HUB_STAFF_ONLY' using errcode = 'insufficient_privilege';
  end if;
  if p_destination is null or p_destination = p_origin
     or not exists (select 1 from public.nodes where id = p_destination and type in ('city_hub', 'gateway')) then
    raise exception 'BAD_DESTINATION' using errcode = 'check_violation';
  end if;
  if p_date is null or p_date < private.pk_today() or p_date > private.pk_today() + 14 then
    raise exception 'BAD_DATE' using errcode = 'check_violation';
  end if;
  if p_max_kg is null or p_max_kg <= 0 or p_max_kg > 25 then
    raise exception 'BAD_WEIGHT' using errcode = 'check_violation';
  end if;
  select array_agg(distinct upper(regexp_replace(b, '\s', '', 'g'))) into bags
  from unnest(coalesce(p_bags, '{}')) b where btrim(b) <> '';
  if bags is null or cardinality(bags) = 0 or cardinality(bags) > 10
     or cardinality(bags) <> (select count(*) from unnest(p_bags) b where btrim(b) <> '') then
    raise exception 'BAD_BAGS' using errcode = 'check_violation';
  end if;
  if exists (select 1 from unnest(bags) b where b !~ '^[A-Z0-9-]{4,30}$') then
    raise exception 'BAD_BAGS' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.carrier_offer_bags where bag_id = any (bags)) then
    raise exception 'BAG_USED' using errcode = 'unique_violation';
  end if;
  select split_part(code, '-', 2) into oc from public.nodes where id = p_origin;
  insert into public.carrier_route_offers
    (code, origin_node_id, destination_node_id, travel_date, max_weight_kg, created_by)
  values ('RO-' || oc || '-' || lpad(nextval('private.route_offer_seq')::text, 6, '0'),
          p_origin, p_destination, p_date, round(p_max_kg, 1), me)
  returning * into o;
  insert into public.carrier_offer_bags (offer_id, bag_id) select o.id, b from unnest(bags) b;
  return jsonb_build_object('id', o.id, 'code', o.code, 'bags', cardinality(bags));
end $$;

-- Origin hub cancels an offer that has not left yet.
create function public.cancel_route_offer(p_offer uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o public.carrier_route_offers;
begin
  select * into o from public.carrier_route_offers where id = p_offer for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'no_data_found'; end if;
  if not private.works_at(o.origin_node_id) then
    raise exception 'HUB_STAFF_ONLY' using errcode = 'insufficient_privilege';
  end if;
  if o.status not in ('OPEN', 'ACCEPTED') then
    raise exception 'WRONG_STATUS' using errcode = 'check_violation';
  end if;
  update public.carrier_route_offers
     set status = 'CANCELLED', cancelled_by = (select auth.uid()), cancelled_at = now()
   where id = o.id;
  return jsonb_build_object('status', 'CANCELLED');
end $$;

-- Offers a hub sends or receives (active and the last 7 days).
create function public.hub_route_offers(p_node uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.works_at(p_node) then
    raise exception 'HUB_STAFF_ONLY' using errcode = 'insufficient_privilege';
  end if;
  return coalesce((
    select jsonb_agg(row_to_json(q) order by q.travel_date, q.code)
    from (
      select o.id, o.code, o.status, o.travel_date, o.max_weight_kg,
             (o.origin_node_id = p_node) as outgoing,
             orig.code as origin_code, dest.code as destination_code,
             p.full_name as carrier_name, p.phone as carrier_phone, o.all_bags_received,
             (select array_agg(b.bag_id order by b.bag_id) from public.carrier_offer_bags b where b.offer_id = o.id) as bags
      from public.carrier_route_offers o
      join public.nodes orig on orig.id = o.origin_node_id
      join public.nodes dest on dest.id = o.destination_node_id
      left join public.profiles p on p.id = o.carrier_id
      where (o.origin_node_id = p_node or (o.destination_node_id = p_node and o.status <> 'CANCELLED'))
        and (o.status in ('OPEN', 'ACCEPTED', 'HANDED_OVER') or o.created_at > now() - interval '7 days')
      limit 200
    ) q), '[]'::jsonb);
end $$;

-- Carrier view: open offers on my route (from today) and my own offers.
create function public.carrier_route_offers_for_me() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r record; me uuid := (select auth.uid());
begin
  select * into r from private.my_carrier_route() limit 1;
  if not found then
    raise exception 'CARRIER_ONLY' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object(
    'days', to_jsonb(r.days),
    'open', coalesce((
      select jsonb_agg(row_to_json(q) order by q.travel_date, q.code) from (
        select o.id, o.code, o.travel_date, o.max_weight_kg, orig.code as origin_code, oc.name as origin_city,
               dest.code as destination_code, dc.name as destination_city,
               (select count(*) from public.carrier_offer_bags b where b.offer_id = o.id) as bag_count,
               extract(isodow from o.travel_date)::int = any (r.days) as on_my_day
        from public.carrier_route_offers o
        join public.nodes orig on orig.id = o.origin_node_id join public.cities oc on oc.id = orig.city_id
        join public.nodes dest on dest.id = o.destination_node_id join public.cities dc on dc.id = dest.city_id
        where o.status = 'OPEN' and o.travel_date >= private.pk_today()
          and ((o.origin_node_id = r.from_node and o.destination_node_id = r.to_node)
            or (o.origin_node_id = r.to_node and o.destination_node_id = r.from_node))
        limit 50) q), '[]'::jsonb),
    'mine', coalesce((
      select jsonb_agg(row_to_json(q) order by q.travel_date desc, q.code) from (
        select o.id, o.code, o.status, o.travel_date, o.max_weight_kg, orig.code as origin_code,
               oc.name as origin_city, orig.address as origin_address, dest.code as destination_code,
               dc.name as destination_city, dest.address as destination_address,
               (select array_agg(b.bag_id order by b.bag_id) from public.carrier_offer_bags b where b.offer_id = o.id) as bags
        from public.carrier_route_offers o
        join public.nodes orig on orig.id = o.origin_node_id join public.cities oc on oc.id = orig.city_id
        join public.nodes dest on dest.id = o.destination_node_id join public.cities dc on dc.id = dest.city_id
        where o.carrier_id = me and (o.status in ('ACCEPTED', 'HANDED_OVER') or o.created_at > now() - interval '30 days')
        limit 50) q), '[]'::jsonb));
end $$;

-- Carrier accepts an open offer on their route: first come, at most 2 active trips at a time.
create function public.accept_route_offer(p_offer uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  r record;
  o public.carrier_route_offers;
begin
  select * into r from private.my_carrier_route() limit 1;
  if not found then
    raise exception 'CARRIER_ONLY' using errcode = 'insufficient_privilege';
  end if;
  select * into o from public.carrier_route_offers where id = p_offer for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'no_data_found'; end if;
  if o.carrier_id = me and o.status = 'ACCEPTED' then
    return jsonb_build_object('status', 'ACCEPTED', 'repeat', true);
  end if;
  if o.status <> 'OPEN' then
    raise exception 'TAKEN' using errcode = 'check_violation';
  end if;
  if o.travel_date < private.pk_today() then
    raise exception 'EXPIRED' using errcode = 'check_violation';
  end if;
  if not ((o.origin_node_id = r.from_node and o.destination_node_id = r.to_node)
       or (o.origin_node_id = r.to_node and o.destination_node_id = r.from_node)) then
    raise exception 'NOT_YOUR_ROUTE' using errcode = 'insufficient_privilege';
  end if;
  if (select count(*) from public.carrier_route_offers
      where carrier_id = me and status in ('ACCEPTED', 'HANDED_OVER')) >= 2 then
    raise exception 'TOO_MANY_TRIPS' using errcode = 'check_violation';
  end if;
  update public.carrier_route_offers set status = 'ACCEPTED', carrier_id = me, accepted_at = now()
   where id = o.id;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'route_offer_accepted', 'carrier_route_offer', o.id::text, jsonb_build_object('code', o.code));
  return jsonb_build_object('status', 'ACCEPTED', 'repeat', false);
end $$;

-- Origin hub hands the bags to the carrier: every scanned bag must match the offer exactly.
create function public.record_route_offer_handover(p_offer uuid, p_bags text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  o public.carrier_route_offers;
  scanned text[];
  missing text[];
  extra text[];
begin
  select * into o from public.carrier_route_offers where id = p_offer for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'no_data_found'; end if;
  if not private.works_at(o.origin_node_id) then
    raise exception 'HUB_STAFF_ONLY' using errcode = 'insufficient_privilege';
  end if;
  if o.status <> 'ACCEPTED' then
    raise exception 'WRONG_STATUS' using errcode = 'check_violation';
  end if;
  select coalesce(array_agg(distinct upper(regexp_replace(b, '\s', '', 'g'))), '{}') into scanned
  from unnest(coalesce(p_bags, '{}')) b where btrim(b) <> '';
  select coalesce(array_agg(b.bag_id), '{}') into missing
  from public.carrier_offer_bags b where b.offer_id = o.id and not (b.bag_id = any (scanned));
  select coalesce(array_agg(s), '{}') into extra from unnest(scanned) s
  where not exists (select 1 from public.carrier_offer_bags b where b.offer_id = o.id and b.bag_id = s);
  if cardinality(missing) > 0 or cardinality(extra) > 0 then
    return jsonb_build_object('ok', false, 'missing', to_jsonb(missing), 'extra', to_jsonb(extra));
  end if;
  update public.carrier_offer_bags set handed_over = true where offer_id = o.id;
  update public.carrier_route_offers
     set status = 'HANDED_OVER', handed_over_by = (select auth.uid()), handed_over_at = now()
   where id = o.id;
  return jsonb_build_object('ok', true, 'missing', '[]'::jsonb, 'extra', '[]'::jsonb);
end $$;

-- Destination hub receives: missing or unexpected bags open a hub incident.
create function public.record_route_offer_receipt(p_offer uuid, p_bags text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  o public.carrier_route_offers;
  scanned text[];
  missing text[];
  extra text[];
  inc uuid;
begin
  select * into o from public.carrier_route_offers where id = p_offer for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'no_data_found'; end if;
  if not private.works_at(o.destination_node_id) then
    raise exception 'HUB_STAFF_ONLY' using errcode = 'insufficient_privilege';
  end if;
  if o.status <> 'HANDED_OVER' then
    raise exception 'WRONG_STATUS' using errcode = 'check_violation';
  end if;
  select coalesce(array_agg(distinct upper(regexp_replace(b, '\s', '', 'g'))), '{}') into scanned
  from unnest(coalesce(p_bags, '{}')) b where btrim(b) <> '';
  update public.carrier_offer_bags set received = (bag_id = any (scanned)) where offer_id = o.id;
  select coalesce(array_agg(b.bag_id order by b.bag_id), '{}') into missing
  from public.carrier_offer_bags b where b.offer_id = o.id and not b.received;
  select coalesce(array_agg(s order by s), '{}') into extra from unnest(scanned) s
  where not exists (select 1 from public.carrier_offer_bags b where b.offer_id = o.id and b.bag_id = s);
  update public.carrier_route_offers
     set status = 'RECEIVED', received_by = me, received_at = now(),
         all_bags_received = (cardinality(missing) = 0 and cardinality(extra) = 0)
   where id = o.id;
  if cardinality(missing) > 0 or cardinality(extra) > 0 then
    insert into public.incidents (kind, severity, node_id, description, reported_by)
    values (case when cardinality(missing) > 0 then 'LOST' else 'OTHER' end::public.incident_kind,
            case when cardinality(missing) > 0 then 3 else 2 end, o.destination_node_id,
            'Community carrier trip ' || o.code || ': '
              || case when cardinality(missing) > 0 then 'missing bags ' || array_to_string(missing, ', ') else '' end
              || case when cardinality(missing) > 0 and cardinality(extra) > 0 then '; ' else '' end
              || case when cardinality(extra) > 0 then 'unexpected bags ' || array_to_string(extra, ', ') else '' end,
            me)
    returning id into inc;
  end if;
  return jsonb_build_object('ok', inc is null, 'missing', to_jsonb(missing), 'extra', to_jsonb(extra),
                            'incident', inc);
end $$;

revoke all on function public.create_route_offer(uuid, uuid, date, numeric, text[]),
  public.cancel_route_offer(uuid), public.hub_route_offers(uuid),
  public.carrier_route_offers_for_me(), public.accept_route_offer(uuid),
  public.record_route_offer_handover(uuid, text[]), public.record_route_offer_receipt(uuid, text[])
  from public, anon;
grant execute on function public.create_route_offer(uuid, uuid, date, numeric, text[]),
  public.cancel_route_offer(uuid), public.hub_route_offers(uuid),
  public.carrier_route_offers_for_me(), public.accept_route_offer(uuid),
  public.record_route_offer_handover(uuid, text[]), public.record_route_offer_receipt(uuid, text[])
  to authenticated;
revoke all on function private.my_carrier_route() from public, anon, authenticated;
