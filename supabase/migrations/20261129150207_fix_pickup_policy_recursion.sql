-- The pickup_requests and job_offers read policies referenced each other, which
-- Postgres rejects as infinite recursion. Each now calls a SECURITY DEFINER helper
-- that reads the other table without re-entering its policy.

create function private.my_requested_pickup_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select r.id from public.pickup_requests r where r.requester_id = (select auth.uid());
$$;

create function private.my_offered_pickup_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select o.request_id from public.job_offers o
  where o.rider_id = (select auth.uid()) and o.response in ('PENDING', 'COUNTERED');
$$;

revoke all on function private.my_requested_pickup_ids(), private.my_offered_pickup_ids() from public, anon;
grant execute on function private.my_requested_pickup_ids(), private.my_offered_pickup_ids() to authenticated;

drop policy pickup_requests_read on public.pickup_requests;
create policy pickup_requests_read on public.pickup_requests for select to authenticated using (
  requester_id = (select auth.uid())
  or rider_id = (select auth.uid())
  or id in (select private.my_offered_pickup_ids())
  or (select private.is_admin())
);

drop policy job_offers_requester_counters on public.job_offers;
create policy job_offers_requester_counters on public.job_offers for select to authenticated using (
  response = 'COUNTERED' and request_id in (select private.my_requested_pickup_ids())
);
