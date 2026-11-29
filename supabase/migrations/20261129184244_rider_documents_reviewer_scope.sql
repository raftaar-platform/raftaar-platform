-- T-073: identity documents are visible only to the rider, admins, and the manager of
-- the rider's home hub (not every staff member at that hub).
create function private.reviewable_rider_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select r.profile_id from public.riders r
  join public.role_assignments ra on ra.node_id = r.home_node_id
  where ra.profile_id = (select auth.uid()) and ra.role = 'hub_manager' and ra.revoked_at is null;
$$;
revoke all on function private.reviewable_rider_ids() from public, anon;
grant execute on function private.reviewable_rider_ids() to authenticated;

alter policy rider_documents_read on public.rider_documents using (
  rider_id = (select auth.uid()) or (select private.is_admin())
  or rider_id in (select private.reviewable_rider_ids())
);

alter policy rider_docs_read on storage.objects using (
  bucket_id = 'rider-docs' and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or (select private.is_admin())
    or (storage.foldername(name))[1] in (select private.reviewable_rider_ids()::text)
  )
);
