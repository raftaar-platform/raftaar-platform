-- T-202: go-live readiness and the week-1 WhatsApp parallel run. Read-only views for admins;
-- nothing here changes parcels, money or proof of delivery.
create function public.go_live_readiness() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_any_role(array['super_admin', 'admin']::public.app_role[]) then
    raise exception 'ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object(
    'corridors', coalesce((select jsonb_agg(jsonb_build_object(
        'id', c.id, 'origin', o.code, 'destination', d.code, 'active', c.active, 'operator', op.name,
        'contract_active', exists (select 1 from public.carrier_contracts cc where cc.corridor_id = c.id
          and cc.status = 'ACTIVE' and cc.valid_from <= current_date and (cc.valid_to is null or cc.valid_to >= current_date)),
        'delivered', (select count(*) from public.parcels p where p.origin_node_id = c.origin_node_id
          and p.destination_node_id = c.destination_node_id and p.state = 'DELIVERED'),
        'in_flight', (select count(*) from public.parcels p where p.origin_node_id = c.origin_node_id
          and p.destination_node_id = c.destination_node_id
          and p.state not in ('DELIVERED', 'RTO_DELIVERED', 'CANCELLED', 'LOST_DAMAGED')))
        order by o.code, d.code)
      from public.corridors c join public.nodes o on o.id = c.origin_node_id
      join public.nodes d on d.id = c.destination_node_id
      left join public.transport_operators op on op.id = c.operator_id), '[]'::jsonb),
    'finance_users', (select count(distinct profile_id) from public.role_assignments
      where role = 'finance' and revoked_at is null),
    'riders_active', (select count(*) from public.riders where active),
    'active_rate_card', exists (select 1 from public.pricing_rule_sets where status = 'ACTIVE'),
    'open_alerts', (select count(*) from public.system_alerts where resolved_at is null));
end $$;

-- One line per pilot seller for a Pakistan day: what to send them on WhatsApp in week 1.
create function public.pilot_daily_updates(p_day date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_day date := coalesce(p_day, private.pk_now()::date);
  v_from timestamptz := v_day::timestamp at time zone 'Asia/Karachi';
  v_to timestamptz := (v_day + 1)::timestamp at time zone 'Asia/Karachi';
begin
  if not private.has_any_role(array['super_admin', 'admin']::public.app_role[]) then
    raise exception 'ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'business_name', ps.business_name, 'contact_phone', ps.contact_phone, 'seller_no', s.seller_no,
      'booked', (select count(*) from public.parcels p where p.seller_id = s.id and p.created_at >= v_from and p.created_at < v_to),
      'delivered', (select count(*) from public.parcels p where p.seller_id = s.id and p.delivered_at >= v_from and p.delivered_at < v_to),
      'cod_delivered_minor', (select coalesce(sum(p.cod_amount_minor), 0) from public.parcels p
        where p.seller_id = s.id and p.delivered_at >= v_from and p.delivered_at < v_to),
      'failed', (select count(distinct e.parcel_id) from public.parcel_events e join public.parcels p on p.id = e.parcel_id
        where p.seller_id = s.id and e.to_state = 'ATTEMPT_FAILED' and e.occurred_at >= v_from and e.occurred_at < v_to),
      'open', (select count(*) from public.parcels p where p.seller_id = s.id
        and p.state not in ('DELIVERED', 'RTO_DELIVERED', 'CANCELLED', 'LOST_DAMAGED')))
      order by ps.business_name)
    from public.pilot_sellers ps
    join public.profiles pr on lower(pr.email) = lower(ps.email)
    join lateral (
      select s.* from public.role_assignments ra join public.sellers s on s.id = ra.seller_id
      where ra.profile_id = pr.id and ra.role = 'seller_owner' and ra.revoked_at is null
      order by s.created_at limit 1) s on true
    where ps.removed_at is null and s.status = 'active'), '[]'::jsonb);
end $$;

revoke all on function public.go_live_readiness(), public.pilot_daily_updates(date) from public, anon;
grant execute on function public.go_live_readiness(), public.pilot_daily_updates(date) to authenticated;
