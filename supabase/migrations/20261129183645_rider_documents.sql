-- T-073 (FL-36): rider document verification per vehicle.
--
-- A rider can be activated (and so offered jobs) only when every document their
-- vehicle needs is VERIFIED and not expired. Reviewers can never approve their own
-- documents. A daily job reminds riders 30 and 7 days before expiry and pauses riders
-- whose documents have expired. Every step is written to the audit log.
-- Files live in the private "rider-docs" bucket under <rider id>/...

create type public.rider_doc_kind as enum
  ('cnic_front', 'cnic_back', 'selfie', 'driving_licence', 'vehicle_registration');
create type public.rider_doc_status as enum ('PENDING', 'VERIFIED', 'REJECTED', 'EXPIRED', 'SUPERSEDED');

-- Same table as packages/domain/src/rider-docs.ts (parity test).
create function private.required_rider_docs(p_vehicle text) returns public.rider_doc_kind[]
language sql immutable set search_path = '' as $$
  select case p_vehicle
    when 'on_foot'          then array['cnic_front', 'cnic_back', 'selfie']
    when 'bicycle'          then array['cnic_front', 'cnic_back', 'selfie']
    when 'public_transport' then array['cnic_front', 'cnic_back', 'selfie']
    when 'motorcycle'       then array['cnic_front', 'cnic_back', 'selfie', 'driving_licence', 'vehicle_registration']
    when 'car'              then array['cnic_front', 'cnic_back', 'selfie', 'driving_licence', 'vehicle_registration']
    when 'van'              then array['cnic_front', 'cnic_back', 'selfie', 'driving_licence', 'vehicle_registration']
  end::public.rider_doc_kind[];
$$;

-- Documents that carry an expiry date the rider must enter.
create function private.rider_doc_needs_expiry(p_kind public.rider_doc_kind) returns boolean
language sql immutable set search_path = '' as $$
  select p_kind in ('cnic_front', 'driving_licence');
$$;

create table public.rider_documents (
  id            uuid primary key default gen_random_uuid(),
  rider_id      uuid not null references public.riders (profile_id) on delete cascade,
  kind          public.rider_doc_kind not null,
  file_path     text not null,
  number_last4  text check (number_last4 ~ '^[0-9A-Z]{4}$'),
  expires_on    date,
  status        public.rider_doc_status not null default 'PENDING',
  reviewed_by   uuid references public.profiles (id),
  reviewed_at   timestamptz,
  reject_reason text,
  created_at    timestamptz not null default now(),
  constraint file_in_own_folder check (file_path ~ ('^' || rider_id::text || '/[A-Za-z0-9._-]{1,80}$')),
  constraint reviewed_has_reviewer check (status in ('PENDING', 'SUPERSEDED') or reviewed_by is not null),
  constraint no_self_review check (reviewed_by is null or reviewed_by <> rider_id),
  constraint rejection_has_reason check (status <> 'REJECTED' or length(trim(coalesce(reject_reason, ''))) >= 5)
);
create unique index rider_documents_one_pending on public.rider_documents (rider_id, kind) where status = 'PENDING';
create unique index rider_documents_one_verified on public.rider_documents (rider_id, kind) where status = 'VERIFIED';
create index rider_documents_expiry_idx on public.rider_documents (expires_on) where status = 'VERIFIED';

-- Complete = every required kind has a VERIFIED, unexpired document.
create function private.rider_docs_complete(p_rider uuid, p_vehicle text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(bool_and(exists (
    select 1 from public.rider_documents d
    where d.rider_id = p_rider and d.kind = k and d.status = 'VERIFIED'
      and (d.expires_on is null or d.expires_on >= current_date)
  )), false)
  from unnest(private.required_rider_docs(p_vehicle)) as k;
$$;

-- No job without documents: a rider cannot be (or stay) active with an incomplete set.
create function private.riders_docs_gate() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.active and not private.rider_docs_complete(new.profile_id, new.vehicle) then
    raise exception 'DOCS_INCOMPLETE: all documents for a % rider must be verified first', new.vehicle
      using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger riders_docs_gate before insert or update of active, vehicle on public.riders
  for each row execute function private.riders_docs_gate();

-- Who may review a rider: admins, or hub managers of the rider's home hub.
create function private.can_review_rider(p_rider uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) <> p_rider and (
    private.is_admin()
    or exists (
      select 1 from public.riders r
      join public.role_assignments ra on ra.node_id = r.home_node_id
      where r.profile_id = p_rider and ra.profile_id = (select auth.uid())
        and ra.role = 'hub_manager' and ra.revoked_at is null));
$$;

create function public.submit_rider_document(
  p_kind public.rider_doc_kind, p_file_path text, p_last4 text default null, p_expires_on date default null
) returns public.rider_documents
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  d public.rider_documents%rowtype;
begin
  if me is null or not exists (select 1 from public.riders where profile_id = me) then
    raise exception 'RIDERS_ONLY' using errcode = 'insufficient_privilege';
  end if;
  if private.rider_doc_needs_expiry(p_kind) and (p_expires_on is null or p_expires_on <= current_date) then
    raise exception 'EXPIRY_REQUIRED: % needs a future expiry date', p_kind using errcode = 'check_violation';
  end if;
  update public.rider_documents set status = 'SUPERSEDED'
  where rider_id = me and kind = p_kind and status = 'PENDING';
  insert into public.rider_documents (rider_id, kind, file_path, number_last4, expires_on)
  values (me, p_kind, p_file_path, upper(p_last4), p_expires_on) returning * into d;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'rider_doc_submitted', 'rider_document', d.id::text, jsonb_build_object('kind', d.kind));
  return d;
end $$;

create function public.review_rider_document(p_doc uuid, p_approve boolean, p_reason text default null)
returns public.rider_documents
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  d public.rider_documents%rowtype;
begin
  select * into d from public.rider_documents where id = p_doc for update;
  if not found then
    raise exception 'DOC_NOT_FOUND' using errcode = 'no_data_found';
  end if;
  if not private.can_review_rider(d.rider_id) then
    raise exception 'NOT_A_REVIEWER: admins or the rider''s hub manager, never the rider'
      using errcode = 'insufficient_privilege';
  end if;
  if d.status <> 'PENDING' then
    raise exception 'DOC_NOT_PENDING' using errcode = 'check_violation';
  end if;
  if p_approve and d.expires_on is not null and d.expires_on < current_date then
    raise exception 'DOC_EXPIRED' using errcode = 'check_violation';
  end if;
  if p_approve then
    update public.rider_documents set status = 'SUPERSEDED'
    where rider_id = d.rider_id and kind = d.kind and status = 'VERIFIED';
  end if;
  update public.rider_documents
  set status = case when p_approve then 'VERIFIED' else 'REJECTED' end::public.rider_doc_status,
      reviewed_by = me, reviewed_at = now(), reject_reason = case when p_approve then null else p_reason end
  where id = d.id returning * into d;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, case when p_approve then 'rider_doc_verified' else 'rider_doc_rejected' end,
          'rider_document', d.id::text, jsonb_build_object('kind', d.kind, 'reason', d.reject_reason));
  insert into public.notifications (channel, recipient_id, template, payload, dedupe_key)
  values ('EMAIL', d.rider_id, 'rider_doc_reviewed',
          jsonb_build_object('kind', d.kind, 'status', d.status, 'reason', d.reject_reason),
          'rider_doc_reviewed:' || d.id);
  return d;
end $$;

-- Activate or pause a rider. Activation still passes the documents gate.
create function public.set_rider_active(p_rider uuid, p_active boolean)
returns public.riders
language plpgsql security definer set search_path = '' as $$
declare
  r public.riders%rowtype;
begin
  if not private.can_review_rider(p_rider) then
    raise exception 'NOT_A_REVIEWER' using errcode = 'insufficient_privilege';
  end if;
  update public.riders set active = p_active where profile_id = p_rider returning * into r;
  if not found then
    raise exception 'RIDER_NOT_FOUND' using errcode = 'no_data_found';
  end if;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values ((select auth.uid()), case when p_active then 'rider_activated' else 'rider_paused' end,
          'rider', p_rider::text, jsonb_build_object('vehicle', r.vehicle));
  return r;
end $$;

-- Daily: expiry reminders at 30 and 7 days, then expire documents and pause riders.
create function private.rider_documents_daily() returns void
language plpgsql security definer set search_path = '' as $$
declare
  d record;
begin
  for d in
    select doc.id, doc.rider_id, doc.kind, doc.expires_on,
           case when doc.expires_on <= current_date + 7 then 7 else 30 end as days
    from public.rider_documents doc
    where doc.status = 'VERIFIED' and doc.expires_on between current_date and current_date + 30
  loop
    insert into public.notifications (channel, recipient_id, template, payload, dedupe_key)
    values ('EMAIL', d.rider_id, 'rider_doc_expiring',
            jsonb_build_object('kind', d.kind, 'expires_on', d.expires_on, 'days', d.days),
            'rider_doc_expiring:' || d.id || ':' || d.days)
    on conflict (dedupe_key) do nothing;
  end loop;

  update public.rider_documents set status = 'EXPIRED'
  where status = 'VERIFIED' and expires_on < current_date;

  for d in
    update public.riders r set active = false
    where r.active and not private.rider_docs_complete(r.profile_id, r.vehicle)
    returning r.profile_id
  loop
    insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
    values (null, 'rider_paused', 'rider', d.profile_id::text, '{"reason": "document_expired"}');
    insert into public.notifications (channel, recipient_id, template, dedupe_key)
    values ('EMAIL', d.profile_id, 'rider_paused_documents',
            'rider_paused_documents:' || d.profile_id || ':' || current_date)
    on conflict (dedupe_key) do nothing;
  end loop;
end $$;

select cron.schedule('rider-documents-daily', '15 0 * * *', 'select private.rider_documents_daily()');

revoke all on function private.required_rider_docs(text), private.rider_doc_needs_expiry(public.rider_doc_kind),
  private.rider_docs_complete(uuid, text), private.can_review_rider(uuid), private.rider_documents_daily()
  from public, anon, authenticated;
revoke all on function public.submit_rider_document(public.rider_doc_kind, text, text, date),
  public.review_rider_document(uuid, boolean, text), public.set_rider_active(uuid, boolean) from public, anon;
grant execute on function public.submit_rider_document(public.rider_doc_kind, text, text, date),
  public.review_rider_document(uuid, boolean, text), public.set_rider_active(uuid, boolean) to authenticated;

-- RLS: riders see their own documents, reviewers see the riders they may review.
-- No direct writes: everything goes through the functions above.
alter table public.rider_documents enable row level security;
grant select on public.rider_documents to authenticated;
create policy rider_documents_read on public.rider_documents for select to authenticated using (
  rider_id = (select auth.uid()) or (select private.is_admin())
  or rider_id in (
    select r.profile_id from public.riders r where r.home_node_id in (select private.my_node_ids()))
);

-- Private storage bucket. Riders upload only into their own folder; nobody can
-- overwrite or delete a submitted file (a new upload means a new document).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('rider-docs', 'rider-docs', false, 5242880, array['image/jpeg', 'image/png', 'application/pdf'])
on conflict (id) do nothing;

create policy rider_docs_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'rider-docs' and (storage.foldername(name))[1] = (select auth.uid())::text
);
create policy rider_docs_read on storage.objects for select to authenticated using (
  bucket_id = 'rider-docs' and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or (select private.is_admin())
    or (storage.foldername(name))[1] in (
      select r.profile_id::text from public.riders r where r.home_node_id in (select private.my_node_ids()))
  )
);
