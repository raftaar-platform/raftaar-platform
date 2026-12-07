-- T-127 / T-128: outlet (counter) partners and hub partners apply online (founder request 7 Dec;
-- terms ADR 0015). Admin approval creates the node and gives the applicant the staff role:
-- outlet -> franchise_outlet under the city's hub + counter_agent; hub -> city_hub + hub_staff.
-- Fees and commission are only recorded in ADR 0015 here; money posting comes with T-143.

create table public.partner_applications (
  id            uuid primary key default gen_random_uuid(),
  ref_no        bigint generated always as identity unique,
  ref           text generated always as ('RXA-' || lpad(ref_no::text, 6, '0')) stored,
  kind          text not null check (kind in ('outlet', 'hub')),
  applicant_id  uuid not null references public.profiles (id),
  business_name text not null check (char_length(btrim(business_name)) between 2 and 120),
  contact_name  text not null check (char_length(btrim(contact_name)) between 2 and 120),
  phone         text not null check (phone ~ '^\+923[0-9]{9}$'),
  city_id       uuid not null references public.cities (id),
  address       text not null check (char_length(btrim(address)) between 10 and 500),
  cnic_last4    text not null check (cnic_last4 ~ '^[0-9]{4}$'),
  area_sqft     integer check (area_sqft is null or area_sqft between 50 and 200000),
  staff_count   integer check (staff_count is null or staff_count between 1 and 500),
  note          text check (note is null or char_length(note) <= 500),
  status        text not null default 'PENDING' check (status in ('PENDING', 'APPROVED', 'REJECTED')),
  node_id       uuid references public.nodes (id),
  reviewed_by   uuid references public.profiles (id),
  reviewed_at   timestamptz,
  reject_reason text,
  created_at    timestamptz not null default now(),
  constraint hub_has_space check (kind <> 'hub' or (area_sqft is not null and staff_count is not null)),
  constraint rejected_has_reason check (status <> 'REJECTED' or char_length(btrim(coalesce(reject_reason, ''))) >= 5),
  constraint approved_has_node check (status <> 'APPROVED' or node_id is not null)
);
create unique index partner_app_one_open on public.partner_applications (applicant_id, kind) where status = 'PENDING';
alter table public.partner_applications enable row level security;
create policy partner_app_read on public.partner_applications for select to authenticated using (
  applicant_id = (select auth.uid()) or (select private.is_admin()));

create function public.apply_as_partner(
  p_kind text, p_business text, p_contact text, p_phone text, p_city uuid, p_address text,
  p_cnic_last4 text, p_area_sqft int default null, p_staff int default null, p_note text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  a public.partner_applications;
begin
  if me is null then
    raise exception 'SIGN_IN_REQUIRED' using errcode = 'insufficient_privilege';
  end if;
  if p_kind not in ('outlet', 'hub') then
    raise exception 'BAD_KIND' using errcode = 'check_violation';
  end if;
  select * into a from public.partner_applications where applicant_id = me and kind = p_kind and status = 'PENDING';
  if found then
    return jsonb_build_object('ref', a.ref, 'repeat', true);
  end if;
  if char_length(btrim(coalesce(p_business, ''))) not between 2 and 120
     or char_length(btrim(coalesce(p_contact, ''))) not between 2 and 120 then
    raise exception 'NAME_REQUIRED' using errcode = 'check_violation';
  end if;
  if coalesce(p_phone, '') !~ '^\+923[0-9]{9}$' then
    raise exception 'PHONE_REQUIRED' using errcode = 'check_violation';
  end if;
  if char_length(btrim(coalesce(p_address, ''))) not between 10 and 500 then
    raise exception 'ADDRESS_REQUIRED' using errcode = 'check_violation';
  end if;
  if coalesce(p_cnic_last4, '') !~ '^[0-9]{4}$' then
    raise exception 'CNIC_REQUIRED' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.cities where id = p_city and active) then
    raise exception 'UNKNOWN_CITY' using errcode = 'check_violation';
  end if;
  if p_kind = 'hub' and (p_area_sqft is null or p_area_sqft not between 50 and 200000
                         or p_staff is null or p_staff not between 1 and 500) then
    raise exception 'SPACE_REQUIRED' using errcode = 'check_violation';
  end if;
  insert into public.partner_applications (kind, applicant_id, business_name, contact_name, phone, city_id,
    address, cnic_last4, area_sqft, staff_count, note)
  values (p_kind, me, btrim(p_business), btrim(p_contact), p_phone, p_city, btrim(p_address), p_cnic_last4,
    case when p_kind = 'hub' then p_area_sqft end, case when p_kind = 'hub' then p_staff end,
    nullif(btrim(coalesce(p_note, '')), ''))
  returning * into a;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'partner_applied', 'partner_application', a.id::text, jsonb_build_object('kind', p_kind, 'ref', a.ref));
  return jsonb_build_object('ref', a.ref, 'repeat', false);
end $$;

create function public.my_partner_applications() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('ref', a.ref, 'kind', a.kind, 'status', a.status,
    'business', a.business_name, 'city', c.name, 'reason', a.reject_reason, 'created_at', a.created_at)
    order by a.created_at desc), '[]'::jsonb)
  from public.partner_applications a join public.cities c on c.id = a.city_id
  where a.applicant_id = (select auth.uid())
$$;

-- Admin queue: pending first, then the last 30 days of decisions.
create function public.partner_application_queue() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'ref', a.ref, 'kind', a.kind, 'status', a.status,
      'business', a.business_name, 'contact', a.contact_name, 'phone', a.phone, 'email', p.email,
      'city', c.name, 'address', a.address, 'cnic_last4', a.cnic_last4, 'area_sqft', a.area_sqft,
      'staff_count', a.staff_count, 'note', a.note, 'created_at', a.created_at, 'reason', a.reject_reason,
      'node_code', n.code) order by (a.status = 'PENDING') desc, a.created_at), '[]'::jsonb)
    from public.partner_applications a
    join public.cities c on c.id = a.city_id
    join public.profiles p on p.id = a.applicant_id
    left join public.nodes n on n.id = a.node_id
    where a.status = 'PENDING' or a.reviewed_at > now() - interval '30 days');
end $$;

-- Approve: create the node and grant the role in one step. Reject: reason shown to the applicant.
create function public.review_partner_application(
  p_id uuid, p_approve boolean, p_node_code text default null, p_reason text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  a public.partner_applications;
  parent uuid;
  node uuid;
  v_code text := upper(btrim(coalesce(p_node_code, '')));
  tz text;
begin
  if not private.is_admin() then
    raise exception 'ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  select * into a from public.partner_applications where id = p_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'no_data_found';
  end if;
  if a.status <> 'PENDING' then
    -- Second press: report the decision already made.
    return jsonb_build_object('ref', a.ref, 'status', a.status, 'repeat', true);
  end if;
  if a.applicant_id = me then
    raise exception 'NOT_YOUR_OWN' using errcode = 'insufficient_privilege';
  end if;
  if not p_approve then
    if char_length(btrim(coalesce(p_reason, ''))) < 5 then
      raise exception 'REASON_REQUIRED' using errcode = 'check_violation';
    end if;
    update public.partner_applications set status = 'REJECTED', reject_reason = btrim(p_reason),
      reviewed_by = me, reviewed_at = now() where id = a.id;
  else
    if v_code !~ '^[A-Z]{2,4}-[A-Z]{2,4}-[0-9]{2}$' then
      raise exception 'BAD_NODE_CODE' using errcode = 'check_violation';
    end if;
    if exists (select 1 from public.nodes where nodes.code = v_code) then
      raise exception 'NODE_CODE_TAKEN' using errcode = 'check_violation';
    end if;
    select timezone into tz from public.cities where id = a.city_id;
    if a.kind = 'outlet' then
      parent := private.delivery_node_for_city(a.city_id);
      if parent is null then
        raise exception 'NO_HUB_IN_CITY' using errcode = 'check_violation';
      end if;
      insert into public.nodes (code, type, name, city_id, parent_node_id, address, phone, timezone, active)
      values (v_code, 'franchise_outlet', a.business_name, a.city_id, parent, a.address, a.phone, tz, true)
      returning id into node;
      insert into public.role_assignments (profile_id, role, node_id, granted_by) values (a.applicant_id, 'counter_agent', node, me);
    else
      -- A new hub must not take over the city's deliveries: delivery_node_for_city picks the
      -- first city_hub by code, so the partner hub's code has to sort after the existing ones.
      if exists (select 1 from public.nodes x where x.city_id = a.city_id and x.type = 'city_hub' and x.code >= v_code) then
        raise exception 'CODE_MUST_BE_AFTER_EXISTING_HUB' using errcode = 'check_violation';
      end if;
      insert into public.nodes (code, type, name, city_id, address, phone, timezone, active)
      values (v_code, 'city_hub', a.business_name, a.city_id, a.address, a.phone, tz, true)
      returning id into node;
      insert into public.role_assignments (profile_id, role, node_id, granted_by) values (a.applicant_id, 'hub_staff', node, me);
    end if;
    update public.partner_applications set status = 'APPROVED', node_id = node, reviewed_by = me, reviewed_at = now()
    where id = a.id;
  end if;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, case when p_approve then 'partner_approved' else 'partner_rejected' end, 'partner_application', a.id::text,
    jsonb_build_object('kind', a.kind, 'ref', a.ref, 'node_code', case when p_approve then v_code end));
  return jsonb_build_object('ref', a.ref, 'status', case when p_approve then 'APPROVED' else 'REJECTED' end,
    'node_code', case when p_approve then v_code end, 'repeat', false);
end $$;

revoke all on function public.apply_as_partner(text, text, text, text, uuid, text, text, int, int, text),
  public.my_partner_applications(), public.partner_application_queue(),
  public.review_partner_application(uuid, boolean, text, text) from public, anon;
grant execute on function public.apply_as_partner(text, text, text, text, uuid, text, text, int, int, text),
  public.my_partner_applications(), public.partner_application_queue(),
  public.review_partner_application(uuid, boolean, text, text) to authenticated;
