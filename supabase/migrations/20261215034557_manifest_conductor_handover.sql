-- T-133 (FL-12): the bus conductor confirms the handover of a manifest from a link, with a
-- one-time code the hub staff tell them in person. ADR 0022.
--   * Staff at the origin hub issue a link + 6-digit code for a manifest (draft or locked).
--   * The link shows only the manifest: route, vehicle, crate codes and seal numbers. No parcel,
--     customer or COD data.
--   * The conductor types the code and their name; 5 wrong codes lock the link. Expires in 24 h.
--   * Only hashes of the link and code are stored (private.identity_hash).

create table public.manifest_handovers (
  manifest_id      uuid primary key references public.manifests (id) on delete restrict,
  token_hash       text not null unique,
  code_hash        text not null,
  expires_at       timestamptz not null,
  failed_attempts  int not null default 0 check (failed_attempts >= 0),
  confirmed_at     timestamptz,
  conductor_name   text check (conductor_name is null or length(trim(conductor_name)) between 2 and 80),
  conductor_phone  text check (conductor_phone is null or conductor_phone ~ '^\+[1-9][0-9]{7,14}$'),
  issued_by        uuid references public.profiles (id),
  issued_at        timestamptz not null default now()
);

alter table public.manifest_handovers enable row level security;
grant select on public.manifest_handovers to authenticated;
create policy manifest_handovers_read on public.manifest_handovers for select to authenticated using (
  manifest_id in (select m.id from public.manifests m)
);

-- Staff: make (or remake, while unconfirmed) the link and code. Returns them once.
create function public.issue_manifest_handover(p_manifest uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  m public.manifests%rowtype;
  co public.corridors%rowtype;
  h public.manifest_handovers%rowtype;
  tok text := translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/', '-_');
  v_code text := lpad((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint % 1000000)::text, 6, '0');
  exp timestamptz := now() + interval '24 hours';
begin
  select * into m from public.manifests where id = p_manifest;
  if not found then raise exception 'MANIFEST_NOT_FOUND' using errcode = 'no_data_found'; end if;
  select * into co from public.corridors where id = m.corridor_id;
  if not private.works_at(co.origin_node_id) then
    raise exception 'NOT_STAFF_AT_THIS_NODE' using errcode = 'insufficient_privilege';
  end if;
  if m.status = 'ARRIVED' then raise exception 'MANIFEST_ARRIVED' using errcode = 'check_violation'; end if;
  select * into h from public.manifest_handovers where manifest_id = m.id for update;
  if found and h.confirmed_at is not null then
    raise exception 'HANDOVER_ALREADY_CONFIRMED' using errcode = 'check_violation';
  end if;
  insert into public.manifest_handovers (manifest_id, token_hash, code_hash, expires_at, issued_by)
  values (m.id, private.identity_hash('handover_link', tok), private.identity_hash('handover_code', m.id::text || v_code),
          exp, (select auth.uid()))
  on conflict (manifest_id) do update
    set token_hash = excluded.token_hash, code_hash = excluded.code_hash, expires_at = excluded.expires_at,
        failed_attempts = 0, issued_by = excluded.issued_by, issued_at = now();
  return jsonb_build_object('token', tok, 'code', v_code, 'expires_at', exp);
end $$;

-- Anyone with the link: what is being handed over. Nothing personal.
create function public.partner_manifest_view(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  h public.manifest_handovers%rowtype;
  m public.manifests%rowtype;
  co public.corridors%rowtype;
begin
  if p_token is null or length(p_token) < 20 or length(p_token) > 64 then return null; end if;
  select * into h from public.manifest_handovers where token_hash = private.identity_hash('handover_link', p_token);
  if not found then return null; end if;
  select * into m from public.manifests where id = h.manifest_id;
  select * into co from public.corridors where id = m.corridor_id;
  return jsonb_build_object(
    'manifest', m.code,
    'from', (select code from public.nodes where id = co.origin_node_id),
    'to', (select code from public.nodes where id = co.destination_node_id),
    'vehicle', m.vehicle_number,
    'status', m.status,
    'expired', h.expires_at < now(),
    'locked_out', h.failed_attempts >= 5,
    'confirmed_at', h.confirmed_at,
    'conductor', h.conductor_name,
    'crates', coalesce((
      select jsonb_agg(jsonb_build_object('code', c.code, 'seal', c.seal_number) order by c.code)
      from public.manifest_crates mc join public.crates c on c.id = mc.crate_id
      where mc.manifest_id = m.id), '[]'::jsonb)
  );
end $$;

-- Conductor: confirm with the code. Returns 'ok', 'wrong_code', 'expired', 'locked' or 'done'.
create function public.partner_confirm_handover(p_token text, p_code text, p_name text, p_phone text)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  h public.manifest_handovers%rowtype;
  phone text := nullif(trim(coalesce(p_phone, '')), '');
begin
  if p_token is null or length(p_token) < 20 or length(p_token) > 64 then return 'not_found'; end if;
  select * into h from public.manifest_handovers
  where token_hash = private.identity_hash('handover_link', p_token) for update;
  if not found then return 'not_found'; end if;
  if h.confirmed_at is not null then return 'done'; end if;
  if h.failed_attempts >= 5 then return 'locked'; end if;
  if h.expires_at < now() then return 'expired'; end if;
  if p_name is null or length(trim(p_name)) not between 2 and 80 then return 'name'; end if;
  if phone is not null and phone !~ '^\+[1-9][0-9]{7,14}$' then return 'phone'; end if;
  if p_code is null or h.code_hash <> private.identity_hash('handover_code', h.manifest_id::text || trim(p_code)) then
    update public.manifest_handovers set failed_attempts = failed_attempts + 1 where manifest_id = h.manifest_id;
    return 'wrong_code';
  end if;
  update public.manifest_handovers
  set confirmed_at = now(), conductor_name = trim(p_name), conductor_phone = phone
  where manifest_id = h.manifest_id;
  return 'ok';
end $$;

revoke all on function public.issue_manifest_handover(uuid), public.partner_manifest_view(text),
  public.partner_confirm_handover(text, text, text, text) from public;
grant execute on function public.issue_manifest_handover(uuid) to authenticated;
grant execute on function public.partner_manifest_view(text), public.partner_confirm_handover(text, text, text, text)
  to anon, authenticated;
