-- T-541 (UX fix from T-039): saved buyers. When a seller or counter agent types a buyer's phone,
-- fill name, address and city from their own last parcel to that phone. Read-only; returns only
-- the caller's own past bookings: a seller's parcels, or walk-in parcels booked at a counter the
-- agent works at. No change to parcels, money or proof of delivery.

create function public.recent_recipient(p_phone text, p_node uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  r record;
begin
  if (select auth.uid()) is null then
    raise exception 'NOT_SIGNED_IN' using errcode = '42501';
  end if;
  if coalesce(p_phone, '') !~ '^\+[1-9][0-9]{7,14}$' then
    return null;
  end if;

  if p_node is null then
    select p.receiver_name, p.receiver_address, p.receiver_city_id into r
    from public.parcels p
    where p.receiver_phone = p_phone
      and p.seller_id in (select private.my_seller_ids())
    order by p.created_at desc
    limit 1;
  else
    if not private.can_work_node(p_node) then
      raise exception 'NOT_STAFF' using errcode = '42501';
    end if;
    select p.receiver_name, p.receiver_address, p.receiver_city_id into r
    from public.parcels p
    join public.sellers s on s.id = p.seller_id and s.is_walk_in
    where p.receiver_phone = p_phone
      and p.origin_node_id = p_node
    order by p.created_at desc
    limit 1;
  end if;

  if r is null or r.receiver_name is null then
    return null;
  end if;
  return jsonb_build_object('name', r.receiver_name, 'address', r.receiver_address, 'city', r.receiver_city_id);
end;
$$;

revoke all on function public.recent_recipient(text, uuid) from public, anon;
grant execute on function public.recent_recipient(text, uuid) to authenticated;

comment on function public.recent_recipient(text, uuid) is
  'T-541: name, address and city from the caller''s own last parcel to this phone (seller, or walk-in at a counter node).';

create index if not exists parcels_receiver_phone_created_idx
  on public.parcels (receiver_phone, created_at desc);
