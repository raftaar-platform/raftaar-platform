-- T-538: ratings for ops. Per rider: ratings, average (shown as a score only from 10 ratings, as
-- in T-535), and low ratings; plus the latest 1–2 star ratings with comments, so a supervisor
-- can call the buyer or coach the rider. Admins and hub managers only.

create function public.rider_ratings_report() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (select private.has_any_role(array['super_admin', 'admin', 'hub_manager']::public.app_role[])) then
    raise exception 'NOT_ALLOWED' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object(
    'riders', coalesce((
      select jsonb_agg(x order by x.low desc, x.average nulls last) from (
        select r.rider_id, p.full_name as name, count(*) as ratings,
          case when count(*) >= 10 then round(avg(r.stars)::numeric, 2) end as average,
          count(*) filter (where r.stars <= 2) as low,
          max(r.rated_at) as last_rated
        from public.delivery_ratings r join public.profiles p on p.id = r.rider_id
        where r.stars is not null
        group by r.rider_id, p.full_name) x), '[]'::jsonb),
    'low', coalesce((
      select jsonb_agg(y order by y.rated_at desc) from (
        select r.rated_at, r.stars, r.comment, x.awb, p.full_name as rider
        from public.delivery_ratings r join public.parcels x on x.id = r.parcel_id
        left join public.profiles p on p.id = r.rider_id
        where r.stars <= 2 and r.rated_at > now() - interval '30 days'
        order by r.rated_at desc limit 50) y), '[]'::jsonb));
end $$;
revoke all on function public.rider_ratings_report() from public, anon;
grant execute on function public.rider_ratings_report() to authenticated;
