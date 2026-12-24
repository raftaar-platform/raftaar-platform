-- T-546 (T-039 fix #10): photos on hub incidents and stock counts.
--   * Private bucket hub-photos, one folder per node: <node id>/<uuid>.jpg. Hub staff of that
--     node upload; hub staff of that node, finance and admins read. Nobody overwrites or deletes.
--   * public.hub_photos links each photo to a linehaul incident or a stock count of the same node.
--     Rows are added only through add_hub_photo, which checks the caller, the link and that the
--     file is really in that node's folder. Append-only; at most 5 photos per incident or count.
--   * Proof-of-delivery rules and the parcel state machine are unchanged.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('hub-photos', 'hub-photos', false, 5242880, array['image/jpeg', 'image/png'])
on conflict (id) do nothing;

-- Folder name -> node, without a cast error on junk paths.
create function private.hub_photo_node(p_name text) returns uuid
language sql immutable set search_path = '' as $$
  select case when (storage.foldername(p_name))[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then ((storage.foldername(p_name))[1])::uuid end
$$;

create function private.can_see_hub_photos(p_node uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_node is not null and (
    private.works_at(p_node)
    or private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[]));
$$;

revoke all on function private.hub_photo_node(text), private.can_see_hub_photos(uuid) from public;
grant execute on function private.hub_photo_node(text), private.can_see_hub_photos(uuid) to authenticated;

create policy hub_photos_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'hub-photos' and (select private.works_at(private.hub_photo_node(name))));
create policy hub_photos_read on storage.objects for select to authenticated using (
  bucket_id = 'hub-photos' and (select private.can_see_hub_photos(private.hub_photo_node(name))));

create table public.hub_photos (
  id            bigint generated always as identity primary key,
  node_id       uuid not null references public.nodes (id),
  exception_id  bigint references public.linehaul_exceptions (id),
  count_id      uuid references public.stock_counts (id),
  path          text not null unique,
  taken_by      uuid not null references public.profiles (id),
  created_at    timestamptz not null default now(),
  constraint hub_photo_one_subject check ((exception_id is null) <> (count_id is null))
);
create index hub_photos_exception_idx on public.hub_photos (exception_id) where exception_id is not null;
create index hub_photos_count_idx on public.hub_photos (count_id) where count_id is not null;
create index hub_photos_node_idx on public.hub_photos (node_id, created_at desc);

alter table public.hub_photos enable row level security;
grant select on public.hub_photos to authenticated;
create policy hub_photos_rows_read on public.hub_photos for select to authenticated using (
  (select private.can_see_hub_photos(node_id)));

create function private.hub_photos_append_only() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'HUB_PHOTOS_APPEND_ONLY' using errcode = 'check_violation';
end $$;
create trigger hub_photos_no_change before update or delete on public.hub_photos
  for each row execute function private.hub_photos_append_only();

-- Link an uploaded photo. p_subject: 'incident' (p_ref = linehaul_exceptions.id) or
-- 'count' (p_ref = stock_counts.id). The count may be open (blind) or closed.
create function public.add_hub_photo(p_node uuid, p_subject text, p_ref text, p_path text)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  ex bigint;
  ct uuid;
  n int;
  new_id bigint;
begin
  if not private.works_at(p_node) then
    raise exception 'NOT_STAFF_AT_THIS_NODE' using errcode = 'insufficient_privilege';
  end if;
  if p_path is null or private.hub_photo_node(p_path) is distinct from p_node
     or not exists (select 1 from storage.objects o where o.bucket_id = 'hub-photos' and o.name = p_path) then
    raise exception 'PHOTO_MISSING' using errcode = 'check_violation';
  end if;
  if p_subject = 'incident' and p_ref ~ '^[0-9]{1,18}$' then
    select e.id into ex from public.linehaul_exceptions e where e.id = p_ref::bigint and e.node_id = p_node;
  elsif p_subject = 'count'
        and p_ref ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select c.id into ct from public.stock_counts c where c.id = p_ref::uuid and c.node_id = p_node;
  end if;
  if ex is null and ct is null then
    raise exception 'NOT_FOUND' using errcode = 'no_data_found';
  end if;
  select count(*) into n from public.hub_photos h
  where (ex is not null and h.exception_id = ex) or (ct is not null and h.count_id = ct);
  if n >= 5 then
    raise exception 'TOO_MANY_PHOTOS' using errcode = 'check_violation';
  end if;
  insert into public.hub_photos (node_id, exception_id, count_id, path, taken_by)
  values (p_node, ex, ct, p_path, (select auth.uid()))
  returning id into new_id;
  return new_id;
end $$;

revoke all on function public.add_hub_photo(uuid, text, text, text) from public, anon;
grant execute on function public.add_hub_photo(uuid, text, text, text) to authenticated;

-- Finance and admins: recent hub photos with what they belong to (incident kind, crate, AWB, or
-- the count's date and difference), for /admin/hub-photos.
create function public.hub_photo_feed(p_days int default 14)
returns table (id bigint, path text, node_code text, subject text, label text, ref text,
               taken_by text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[]) then
    raise exception 'NOT_ALLOWED' using errcode = 'insufficient_privilege';
  end if;
  return query
  select h.id, h.path, n.code,
         case when h.exception_id is not null then 'incident' else 'count' end,
         case when h.exception_id is not null then e.kind
              else 'COUNT ' || c.status end,
         case when h.exception_id is not null
              then coalesce(cr.code, '') || coalesce(' ' || (e.details ->> 'awb'), '')
              else c.business_date::text
                   || coalesce(' missing ' || cardinality(c.missing), '')
                   || coalesce(' extra ' || cardinality(c.extra), '') end,
         p.full_name, h.created_at
  from public.hub_photos h
  join public.nodes n on n.id = h.node_id
  left join public.linehaul_exceptions e on e.id = h.exception_id
  left join public.crates cr on cr.id = e.crate_id
  left join public.stock_counts c on c.id = h.count_id
  left join public.profiles p on p.id = h.taken_by
  where h.created_at > now() - make_interval(days => least(greatest(coalesce(p_days, 14), 1), 90))
  order by h.created_at desc
  limit 200;
end $$;

revoke all on function public.hub_photo_feed(int) from public, anon;
grant execute on function public.hub_photo_feed(int) to authenticated;
