-- T-126 slice 3: queue for reviewers (admins, or hub managers of the rider's home hub).
-- Inactive riders that have at least one document, oldest application first, with their
-- current (non-superseded) documents. File paths are read only by reviewers (bucket policy).
create function public.rider_review_queue() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(q order by q ->> 'applied_at'), '[]'::jsonb) from (
    select jsonb_build_object(
      'rider_id', r.profile_id, 'name', p.full_name, 'phone', p.phone, 'email', p.email,
      'vehicle', r.vehicle, 'city', c.name, 'applied_at', r.created_at,
      'documents', (select coalesce(jsonb_agg(jsonb_build_object(
          'id', d.id, 'kind', d.kind, 'status', d.status, 'file_path', d.file_path,
          'expires_on', d.expires_on, 'reason', d.reject_reason) order by d.kind), '[]'::jsonb)
        from public.rider_documents d where d.rider_id = r.profile_id and d.status <> 'SUPERSEDED')) q
    from public.riders r
    join public.profiles p on p.id = r.profile_id
    join public.nodes n on n.id = r.home_node_id
    join public.cities c on c.id = n.city_id
    where not r.active and private.can_review_rider(r.profile_id)
      and exists (select 1 from public.rider_documents d where d.rider_id = r.profile_id and d.status <> 'SUPERSEDED')
    limit 200) s
$$;
revoke all on function public.rider_review_queue() from public, anon;
grant execute on function public.rider_review_queue() to authenticated;
