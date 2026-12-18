-- T-146 (FL-26): incident queue and audit log viewer.
-- Incidents (T-024) could be reported but not worked. Now: a due time by severity
-- (4 critical: 2 h, 3: 8 h, 2: 24 h, 1: 72 h; mirrors packages/domain/src/incident.ts),
-- take / note / close by admins or the node's hub manager, an email to admins for critical
-- incidents, and a search over the append-only audit log for admins.

create function private.incident_due_hours(p_severity smallint) returns int
language sql immutable as $$
  select case p_severity when 4 then 2 when 3 then 8 when 2 then 24 else 72 end;
$$;

alter table public.incidents
  add column due_at timestamptz,
  add column assigned_to uuid references public.profiles (id),
  add column updated_at timestamptz not null default now();
update public.incidents set due_at = created_at + make_interval(hours => private.incident_due_hours(severity)) where due_at is null;
alter table public.incidents alter column due_at set not null;

create function private.incidents_set_due() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.due_at := new.created_at + make_interval(hours => private.incident_due_hours(new.severity));
  return new;
end $$;
create trigger incidents_set_due before insert on public.incidents
  for each row execute function private.incidents_set_due();

create table public.incident_notes (
  id          bigint generated always as identity primary key,
  incident_id uuid not null references public.incidents (id),
  author_id   uuid not null references public.profiles (id),
  note        text not null check (char_length(btrim(note)) between 3 and 2000),
  created_at  timestamptz not null default now()
);
create index incident_notes_incident_idx on public.incident_notes (incident_id, created_at);
alter table public.incident_notes enable row level security;
grant select on public.incident_notes to authenticated;
create policy incident_notes_read on public.incident_notes for select to authenticated using (
  exists (select 1 from public.incidents i where i.id = incident_id));

-- Who may work an incident: admins anywhere; hub managers for incidents at their nodes.
create function private.can_work_incident(p_incident uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_admin() or exists (
    select 1 from public.incidents i
    where i.id = p_incident and i.node_id in (select private.my_node_ids())
      and private.has_any_role(array['hub_manager']::public.app_role[]));
$$;

-- Critical incidents email every admin.
create function private.incidents_alert_admins() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.severity = 4 then
    insert into public.notifications (channel, recipient_id, recipient_email, template, locale, payload, dedupe_key)
    select distinct on (p.id) 'EMAIL'::public.notify_channel, p.id, p.email, 'incident_critical', 'en',
      jsonb_build_object('kind', new.kind, 'description', left(new.description, 300),
        'node', coalesce(' at ' || (select code from public.nodes where id = new.node_id), '')),
      'incident_critical:' || new.id::text || ':' || p.id::text
    from public.role_assignments ra join public.profiles p on p.id = ra.profile_id
    where ra.role in ('super_admin', 'admin') and ra.revoked_at is null and p.email is not null
    on conflict (dedupe_key) do nothing;
  end if;
  return null;
end $$;
create trigger incidents_alert_admins after insert on public.incidents
  for each row execute function private.incidents_alert_admins();

insert into public.email_templates (template, locale, subject, body) values
('incident_critical', 'en', 'Raftaar Express: critical incident ({{kind}})',
 E'A critical incident was reported{{node}}.\n\n{{description}}\n\nOpen the incident queue: https://raftaarexpress.pk/admin/incidents\n\n—\nRaftaar Express · https://raftaarexpress.pk\nThis is an automated message; please do not reply.')
on conflict (template, locale) do nothing;

create function public.take_incident(p_incident uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  i public.incidents;
begin
  if not private.can_work_incident(p_incident) then
    raise exception 'NOT_ALLOWED' using errcode = 'insufficient_privilege';
  end if;
  select * into i from public.incidents where id = p_incident for update;
  if i.status = 'CLOSED' then return 'closed'; end if;
  update public.incidents set status = 'INVESTIGATING', assigned_to = me, updated_at = now() where id = i.id;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'incident_taken', 'incident', i.id::text, jsonb_build_object('from', i.assigned_to));
  return 'ok';
end $$;

create function public.add_incident_note(p_incident uuid, p_note text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
begin
  if not (private.can_work_incident(p_incident)
          or exists (select 1 from public.incidents where id = p_incident and reported_by = me)) then
    raise exception 'NOT_ALLOWED' using errcode = 'insufficient_privilege';
  end if;
  if char_length(btrim(coalesce(p_note, ''))) < 3 then return 'note'; end if;
  if exists (select 1 from public.incidents where id = p_incident and status = 'CLOSED') then return 'closed'; end if;
  insert into public.incident_notes (incident_id, author_id, note) values (p_incident, me, btrim(p_note));
  update public.incidents set updated_at = now() where id = p_incident;
  return 'ok';
end $$;

create function public.close_incident(p_incident uuid, p_note text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
begin
  if not private.can_work_incident(p_incident) then
    raise exception 'NOT_ALLOWED' using errcode = 'insufficient_privilege';
  end if;
  if char_length(btrim(coalesce(p_note, ''))) < 5 then return 'note'; end if;
  update public.incidents set status = 'CLOSED', closed_by = me, closed_at = now(), closing_note = btrim(p_note),
    updated_at = now()
  where id = p_incident and status <> 'CLOSED';
  if not found then return 'closed'; end if;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'incident_closed', 'incident', p_incident::text, jsonb_build_object('note', btrim(p_note)));
  return 'ok';
end $$;

-- The queue: open first, most severe first, overdue flagged. Admins see all; hub managers their nodes.
create function public.incident_queue(p_include_closed boolean default false) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  adm boolean := private.is_admin();
begin
  if not (adm or private.has_any_role(array['hub_manager', 'hub_staff', 'counter_agent']::public.app_role[])) then
    raise exception 'STAFF_ONLY' using errcode = 'insufficient_privilege';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', i.id, 'kind', i.kind, 'severity', i.severity, 'status', i.status, 'description', i.description,
      'node', n.code, 'awb', p.awb, 'reported_by', rp.full_name, 'assigned_to', ap.full_name,
      'assigned_to_me', i.assigned_to = me, 'created_at', i.created_at, 'due_at', i.due_at,
      'overdue', i.status <> 'CLOSED' and i.due_at < now(), 'closing_note', i.closing_note,
      'can_work', private.can_work_incident(i.id),
      'notes', coalesce((select jsonb_agg(jsonb_build_object('at', x.created_at, 'by', xp.full_name, 'note', x.note) order by x.created_at)
        from public.incident_notes x join public.profiles xp on xp.id = x.author_id where x.incident_id = i.id), '[]'::jsonb))
      order by (i.status = 'CLOSED'), i.severity desc, i.due_at)
    from public.incidents i
    left join public.nodes n on n.id = i.node_id
    left join public.parcels p on p.id = i.parcel_id
    left join public.profiles rp on rp.id = i.reported_by
    left join public.profiles ap on ap.id = i.assigned_to
    where (adm or i.node_id in (select private.my_node_ids()) or i.reported_by = me)
      and (p_include_closed or i.status <> 'CLOSED' or i.closed_at > now() - interval '7 days')
    ), '[]'::jsonb);
end $$;

-- Audit log search for admins (the table stays append-only).
create function public.audit_search(
  p_entity_type text default null, p_entity_id text default null, p_action text default null,
  p_actor_email text default null, p_from date default null, p_to date default null, p_limit int default 100
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('at', a.recorded_at, 'actor', coalesce(p.full_name, 'system'),
      'actor_email', p.email, 'action', a.action, 'entity_type', a.entity_type, 'entity_id', a.entity_id,
      'old', a.old_value, 'new', a.new_value) order by a.recorded_at desc, a.id desc)
    from (
      select a0.* from public.audit_log a0
      left join public.profiles p0 on p0.id = a0.actor_id
      where (p_entity_type is null or a0.entity_type = p_entity_type)
        and (p_entity_id is null or a0.entity_id = p_entity_id)
        and (p_action is null or a0.action ilike '%' || p_action || '%')
        and (p_actor_email is null or p0.email ilike p_actor_email)
        and (p_from is null or a0.recorded_at >= (p_from::timestamp at time zone 'Asia/Karachi'))
        and (p_to is null or a0.recorded_at < ((p_to + 1)::timestamp at time zone 'Asia/Karachi'))
      order by a0.recorded_at desc
      limit least(greatest(coalesce(p_limit, 100), 1), 500)
    ) a
    left join public.profiles p on p.id = a.actor_id), '[]'::jsonb);
end $$;

revoke all on function private.incident_due_hours(smallint), private.incidents_set_due(),
  private.incidents_alert_admins() from public, anon, authenticated;
revoke all on function private.can_work_incident(uuid) from public, anon;
grant execute on function private.can_work_incident(uuid) to authenticated;
revoke all on function public.take_incident(uuid), public.add_incident_note(uuid, text), public.close_incident(uuid, text),
  public.incident_queue(boolean), public.audit_search(text, text, text, text, date, date, int) from public, anon;
grant execute on function public.take_incident(uuid), public.add_incident_note(uuid, text), public.close_incident(uuid, text),
  public.incident_queue(boolean), public.audit_search(text, text, text, text, date, date, int) to authenticated;
