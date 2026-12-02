-- T-057: sellers edit or cancel a booking before pickup, with saved versions and restore.
--
-- Edits are allowed only while the parcel is BOOKED (before any hub or rider has it). Every
-- edit first saves the current details as a numbered version, then re-checks the same rules
-- as booking (weight, COD limit for the seller's tier, domestic city) and re-quotes the price
-- (prices are frozen only after BOOKED, T-025). The caller passes the version they saw, so two
-- people editing at once cannot overwrite each other. Restore applies an older version through
-- the same checks. Cancel uses the existing BOOKED/CONFIRMED/PICKUP_FAILED -> CANCELLED edges.
-- State machine and money unchanged. If the buyer's address changes, any location pin the buyer
-- dropped is cleared; if the buyer's email changes, the old link stops and a new one is sent.

create table public.parcel_versions (
  parcel_id   uuid not null references public.parcels (id) on delete restrict,
  version_no  int not null check (version_no >= 1),
  details     jsonb not null,
  saved_by    uuid references public.profiles (id),
  saved_at    timestamptz not null default now(),
  primary key (parcel_id, version_no)
);
alter table public.parcel_versions enable row level security;
create policy parcel_versions_read on public.parcel_versions for select to authenticated using (
  parcel_id in (select id from public.parcels)
);
revoke all on public.parcel_versions from anon, authenticated;
grant select on public.parcel_versions to authenticated;
create trigger parcel_versions_append_only before update or delete on public.parcel_versions
  for each row execute function private.forbid_update_delete();

-- The editable details of a parcel, as stored in a version.
create function private.parcel_details(p public.parcels) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'name', p.receiver_name, 'phone', p.receiver_phone, 'email', p.receiver_email,
    'address', p.receiver_address, 'city', p.receiver_city_id, 'weight_g', p.weight_grams,
    'cod_minor', p.cod_amount_minor, 'declared_minor', p.declared_value_minor,
    'total_minor', (p.price_quote ->> 'total_minor')::bigint)
$$;
revoke all on function private.parcel_details(public.parcels) from public, anon, authenticated;

-- The caller's own parcel (seller owner or staff), locked.
create function private.my_parcel(p_awb text) returns public.parcels
language plpgsql security definer set search_path = '' as $$
declare
  p public.parcels;
begin
  if (select auth.uid()) is null then
    raise exception 'NOT_SIGNED_IN' using errcode = 'insufficient_privilege';
  end if;
  select * into p from public.parcels where awb = upper(btrim(coalesce(p_awb, ''))) for update;
  if not found or p.seller_id not in (select private.my_seller_ids()) then
    raise exception 'NOT_FOUND' using errcode = 'check_violation';
  end if;
  return p;
end $$;
revoke all on function private.my_parcel(text) from public, anon, authenticated;

-- Apply new details to a BOOKED parcel: save the old ones as a version, re-check, re-quote.
create function private.apply_parcel_details(p public.parcels, d jsonb, p_expected int, p_action text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  sel public.sellers;
  lim bigint;
  dest_country char(2);
  svc public.service_type;
  q jsonb;
  nm text := btrim(coalesce(d ->> 'name', ''));
  ph text := btrim(coalesce(d ->> 'phone', ''));
  em text := nullif(lower(btrim(coalesce(d ->> 'email', ''))), '');
  ad text := btrim(coalesce(d ->> 'address', ''));
  city uuid := (d ->> 'city')::uuid;
  w int := (d ->> 'weight_g')::int;
  cod bigint := coalesce((d ->> 'cod_minor')::bigint, 0);
  decl bigint := coalesce((d ->> 'declared_minor')::bigint, 0);
  vno int;
  st public.email_settings;
  tok text;
begin
  if p.state <> 'BOOKED' then
    raise exception 'NOT_EDITABLE:%', p.state using errcode = 'check_violation';
  end if;
  if p_expected is null or p_expected <> p.version then
    raise exception 'CHANGED_BY_SOMEONE_ELSE' using errcode = 'check_violation';
  end if;
  if char_length(nm) not between 2 and 120 then
    raise exception 'NAME_LENGTH' using errcode = 'check_violation';
  end if;
  if ph !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception 'PHONE_INVALID' using errcode = 'check_violation';
  end if;
  if em is not null and em !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'EMAIL_INVALID' using errcode = 'check_violation';
  end if;
  if char_length(ad) < 5 or char_length(ad) > 500 then
    raise exception 'ADDRESS_LENGTH' using errcode = 'check_violation';
  end if;
  if w is null or w < 1 or w > 100000 then
    raise exception 'WEIGHT_OUT_OF_RANGE' using errcode = 'check_violation';
  end if;
  if cod < 0 or decl < 0 then
    raise exception 'AMOUNT_NEGATIVE' using errcode = 'check_violation';
  end if;
  select * into sel from public.sellers where id = p.seller_id;
  select t.cod_limit_minor into lim from public.seller_risk_tiers t where t.tier = sel.risk_tier;
  if cod > coalesce(lim, 0) then
    raise exception 'COD_OVER_LIMIT:%', coalesce(lim, 0) using errcode = 'check_violation';
  end if;
  select country_code into dest_country from public.cities where id = city;
  if dest_country is null then
    raise exception 'UNKNOWN_CITY' using errcode = 'check_violation';
  end if;
  if dest_country <> p.country_code then
    raise exception 'INTERNATIONAL_NOT_SUPPORTED' using errcode = 'check_violation';
  end if;
  svc := case when city = sel.pickup_city_id then 'intra_city' else 'inter_city' end;
  q := private.quote(sel.country_code, svc, sel.pickup_city_id, city, w, cod, decl, null, 'account');

  -- Keep what it was before this change.
  select coalesce(max(version_no), 0) + 1 into vno from public.parcel_versions where parcel_id = p.id;
  insert into public.parcel_versions (parcel_id, version_no, details, saved_by)
  values (p.id, vno, private.parcel_details(p), (select auth.uid()));

  update public.parcels
  set receiver_name = nm, receiver_phone = ph, receiver_email = em, receiver_address = ad,
      receiver_city_id = city, service = svc, weight_grams = w, cod_amount_minor = cod,
      declared_value_minor = decl, delivery_fee_minor = (q ->> 'delivery_fee_minor')::bigint,
      price_quote = q
  where id = p.id;

  -- Buyer link: address moved -> the old pin is wrong; email changed -> new link to the new address.
  if ad is distinct from p.receiver_address or city is distinct from p.receiver_city_id then
    update public.buyer_links set pin_lat = null, pin_lng = null, pin_accuracy_m = null
    where parcel_id = p.id;
  end if;
  if em is distinct from p.receiver_email then
    update public.buyer_links set expires_at = now() where parcel_id = p.id and expires_at > now();
    select * into st from public.email_settings where id;
    if em is not null and coalesce(st.buyer_links_enabled, false) then
      tok := translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/', '-_');
      insert into public.buyer_links (parcel_id, token_hash)
      values (p.id, private.identity_hash('buyer_link', tok))
      on conflict (parcel_id) do update
        set token_hash = excluded.token_hash, created_at = now(), expires_at = now() + interval '21 days',
            opened_at = null, confirmed_at = null, pin_lat = null, pin_lng = null, pin_accuracy_m = null,
            landmark = null, changes = 0;
      insert into public.notifications (channel, recipient_email, template, locale, payload, dedupe_key)
      values ('EMAIL', em, 'buyer_confirm', 'ur',
        jsonb_build_object('awb', p.awb, 'shop', sel.business_name, 'name', nm,
          'cod', case when cod > 0 then p.currency || ' ' || to_char(cod / 100.0, 'FM999,999,990') else '0' end,
          'link', st.app_url || '/c/' || tok),
        'buyer_confirm:' || p.id::text || ':v' || vno::text);
    end if;
  end if;

  insert into public.parcel_events (parcel_id, event_type, actor_id, occurred_at, payload)
  values (p.id, p_action, (select auth.uid()), now(), jsonb_build_object('saved_version', vno));
  insert into public.audit_log (actor_id, action, entity_type, entity_id, old_value, new_value)
  values ((select auth.uid()), p_action, 'parcel', p.id::text, private.parcel_details(p),
    jsonb_build_object('name', nm, 'phone', ph, 'email', em, 'address', ad, 'city', city, 'weight_g', w,
      'cod_minor', cod, 'declared_minor', decl, 'total_minor', (q ->> 'total_minor')::bigint));

  return jsonb_build_object('ok', true, 'awb', p.awb, 'saved_version', vno, 'version', p.version + 1,
    'total_minor', (q ->> 'total_minor')::bigint, 'previous_total_minor', (p.price_quote ->> 'total_minor')::bigint);
end $$;
revoke all on function private.apply_parcel_details(public.parcels, jsonb, int, text) from public, anon, authenticated;

create function public.seller_edit_parcel(
  p_awb text, p_expected_version int, p_receiver_name text, p_receiver_phone text,
  p_receiver_address text, p_receiver_city uuid, p_weight_g int, p_cod_minor bigint,
  p_declared_minor bigint, p_receiver_email text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.parcels := private.my_parcel(p_awb);
begin
  return private.apply_parcel_details(p, jsonb_build_object(
    'name', p_receiver_name, 'phone', p_receiver_phone, 'email', p_receiver_email,
    'address', p_receiver_address, 'city', p_receiver_city, 'weight_g', p_weight_g,
    'cod_minor', p_cod_minor, 'declared_minor', p_declared_minor), p_expected_version, 'seller_edit');
end $$;

create function public.seller_restore_parcel_version(p_awb text, p_version_no int, p_expected_version int)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.parcels := private.my_parcel(p_awb);
  d jsonb;
begin
  select details into d from public.parcel_versions where parcel_id = p.id and version_no = p_version_no;
  if d is null then
    raise exception 'VERSION_NOT_FOUND' using errcode = 'check_violation';
  end if;
  return private.apply_parcel_details(p, d, p_expected_version, 'seller_restore');
end $$;

-- Current details plus saved versions, newest first (for the edit page).
create function public.seller_parcel_history(p_awb text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.parcels;
begin
  if (select auth.uid()) is null then
    raise exception 'NOT_SIGNED_IN' using errcode = 'insufficient_privilege';
  end if;
  select * into p from public.parcels where awb = upper(btrim(coalesce(p_awb, '')));
  if not found or p.seller_id not in (select private.my_seller_ids()) then
    raise exception 'NOT_FOUND' using errcode = 'check_violation';
  end if;
  return jsonb_build_object(
    'awb', p.awb, 'state', p.state, 'version', p.version, 'editable', p.state = 'BOOKED',
    'cancellable', p.state in ('BOOKED', 'CONFIRMED', 'PICKUP_FAILED'),
    'current', private.parcel_details(p),
    'versions', coalesce((select jsonb_agg(jsonb_build_object('no', v.version_no, 'saved_at', v.saved_at,
        'details', v.details) order by v.version_no desc)
      from public.parcel_versions v where v.parcel_id = p.id), '[]'::jsonb));
end $$;

-- Seller cancels before pickup. Existing edge to CANCELLED; any open pickup request keeps
-- its other parcels; the buyer link stops working.
create function public.seller_cancel_parcel(p_awb text, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.parcels := private.my_parcel(p_awb);
  why text := btrim(coalesce(p_reason, ''));
begin
  if char_length(why) not between 3 and 300 then
    raise exception 'REASON_REQUIRED' using errcode = 'check_violation';
  end if;
  if p.state not in ('BOOKED', 'CONFIRMED', 'PICKUP_FAILED') then
    raise exception 'NOT_CANCELLABLE:%', p.state using errcode = 'check_violation';
  end if;
  update public.parcels set state = 'CANCELLED' where id = p.id;
  update public.buyer_links set expires_at = now() where parcel_id = p.id and expires_at > now();
  insert into public.parcel_events (parcel_id, event_type, from_state, to_state, actor_id, occurred_at, payload)
  values (p.id, 'seller_cancelled', p.state, 'CANCELLED', (select auth.uid()), now(), jsonb_build_object('reason', why));
  insert into public.audit_log (actor_id, action, entity_type, entity_id, old_value, new_value)
  values ((select auth.uid()), 'seller_cancel', 'parcel', p.id::text, jsonb_build_object('state', p.state),
    jsonb_build_object('state', 'CANCELLED', 'reason', why));
  return jsonb_build_object('ok', true, 'awb', p.awb);
end $$;

revoke all on function public.seller_edit_parcel(text, int, text, text, text, uuid, int, bigint, bigint, text) from public, anon;
revoke all on function public.seller_restore_parcel_version(text, int, int) from public, anon;
revoke all on function public.seller_parcel_history(text) from public, anon;
revoke all on function public.seller_cancel_parcel(text, text) from public, anon;
grant execute on function public.seller_edit_parcel(text, int, text, text, text, uuid, int, bigint, bigint, text) to authenticated;
grant execute on function public.seller_restore_parcel_version(text, int, int) to authenticated;
grant execute on function public.seller_parcel_history(text) to authenticated;
grant execute on function public.seller_cancel_parcel(text, text) to authenticated;
