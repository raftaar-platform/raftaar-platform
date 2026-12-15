-- T-138 (FL-28, ADR 0024; founder decision 16 Dec 2026): buyer collects at an outlet or hub.
--   * State machine: new step DEST_HUB -> DELIVERED (collection at the counter).
--   * Proof of delivery: new method COUNTER_OTP = 6-digit collection code + handover photo +
--     receiver name, at the node holding the parcel.
--   * Money: COD taken at the counter is posted to that node's cash (NODE_CASH), not a rider's.
--   * The code is emailed to the buyer and shown on their buyer link. 7 days, 5 wrong tries.

insert into public.parcel_transitions (from_state, to_state) values ('DEST_HUB', 'DELIVERED')
on conflict do nothing;

alter table public.parcels drop constraint delivered_needs_proof;
alter table public.parcels add constraint delivered_needs_proof check (
  state <> 'DELIVERED' or (
    pod_method is not null and pod_photo_path is not null and delivered_at is not null
    and (
      (pod_method = 'COUNTER_OTP'
         and current_node_id is not null
         and length(trim(coalesce(pod_receiver_name, ''))) > 0)
      or (pod_method in ('EMAIL_OTP', 'HUB_CALL')
         and pod_lat is not null and pod_lng is not null
         and pod_accuracy_m is not null and pod_accuracy_m > 0 and pod_accuracy_m <= 100
         and (pod_method = 'EMAIL_OTP'
              or (pod_call_log_id is not null and length(trim(coalesce(pod_receiver_name, ''))) > 0)))
    )
  )
);

-- Codes live in the private schema: no table grants, only these functions read them.
create table private.collection_codes (
  parcel_id        uuid primary key references public.parcels (id) on delete restrict,
  node_id          uuid not null references public.nodes (id),
  code             text not null check (code ~ '^[0-9]{6}$'),
  issued_at        timestamptz not null default now(),
  expires_at       timestamptz not null,
  failed_attempts  int not null default 0,
  used_at          timestamptz
);

-- Counter staff may upload the handover photo for a parcel waiting at their node.
create policy pod_photos_counter_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'pod-photos' and exists (
    select 1 from public.parcels p
    where p.id::text = (storage.foldername(name))[1]
      and p.state = 'DEST_HUB' and p.current_node_id is not null
      and (select private.works_at(p.current_node_id)))
);

-- COD collected at the counter goes to the node's cash. Otherwise as before (T-060).
create or replace function private.parcels_post_delivery() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  cash_acc uuid;
  payable uuid;
  revenue uuid;
  tax_acc uuid;
  entries jsonb := '[]'::jsonb;
  extra bigint := coalesce((new.price_breakdown ->> 'cod_fee_minor')::bigint, 0)
                + coalesce((new.price_breakdown ->> 'insurance_minor')::bigint, 0);
  tax bigint := coalesce((new.price_breakdown ->> 'tax_minor')::bigint, 0);
begin
  payable := private.ledger_account('SELLER_PAYABLE', new.currency, p_seller => new.seller_id);
  revenue := private.ledger_account('DELIVERY_REVENUE', new.currency);

  if new.cod_amount_minor > 0 then
    if new.pod_method = 'COUNTER_OTP' then
      cash_acc := private.ledger_account('NODE_CASH', new.currency, p_node => new.current_node_id);
    elsif new.assigned_rider_id is null then
      raise exception 'COD parcel % delivered without an assigned rider', new.awb
        using errcode = 'check_violation';
    else
      cash_acc := private.ledger_account('RIDER_CASH', new.currency, p_rider => new.assigned_rider_id);
    end if;
    entries := entries
      || jsonb_build_object('account', cash_acc, 'amount', new.cod_amount_minor)
      || jsonb_build_object('account', payable, 'amount', -new.cod_amount_minor);
  end if;

  if not new.prepaid_at_counter then
    entries := entries
      || jsonb_build_object('account', payable, 'amount', new.delivery_fee_minor)
      || jsonb_build_object('account', revenue, 'amount', -new.delivery_fee_minor);
    if extra > 0 then
      entries := entries
        || jsonb_build_object('account', payable, 'amount', extra)
        || jsonb_build_object('account', revenue, 'amount', -extra);
    end if;
    if tax > 0 then
      tax_acc := private.ledger_account('TAX_PAYABLE', new.currency);
      entries := entries
        || jsonb_build_object('account', payable, 'amount', tax)
        || jsonb_build_object('account', tax_acc, 'amount', -tax);
    end if;
  end if;

  if jsonb_array_length(entries) > 0 then
    perform private.post_journal('parcel_delivered', new.currency, entries, new.id, new.awb,
      null, 'delivered:' || new.id::text);
  end if;
  return null;
end $$;

-- Staff: parcel is on the shelf for collection. Makes (or remakes) the code and emails it.
create function public.ready_for_collection(p_node uuid, p_awb text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.parcels%rowtype;
  st public.email_settings;
  v_code text := lpad((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint % 1000000)::text, 6, '0');
  place text;
begin
  if not private.works_at(p_node) then
    raise exception 'NOT_STAFF_AT_THIS_NODE' using errcode = 'insufficient_privilege';
  end if;
  select * into p from public.parcels where awb = upper(trim(p_awb)) for update;
  if not found then raise exception 'AWB_NOT_FOUND' using errcode = 'no_data_found'; end if;
  if p.state <> 'DEST_HUB' or p.current_node_id is distinct from p_node then
    raise exception 'NOT_WAITING_HERE' using errcode = 'check_violation';
  end if;
  if exists (select 1 from private.collection_codes c where c.parcel_id = p.id and c.used_at is not null) then
    raise exception 'ALREADY_COLLECTED' using errcode = 'check_violation';
  end if;
  insert into private.collection_codes (parcel_id, node_id, code, expires_at)
  values (p.id, p_node, v_code, now() + interval '7 days')
  on conflict (parcel_id) do update
    set node_id = excluded.node_id, code = excluded.code, issued_at = now(),
        expires_at = excluded.expires_at, failed_attempts = 0;
  select n.name || coalesce(', ' || ci.name, '') into place
  from public.nodes n left join public.cities ci on ci.id = n.city_id where n.id = p_node;
  if p.receiver_email is not null then
    select * into st from public.email_settings where id;
    insert into public.notifications (channel, recipient_email, template, locale, payload, dedupe_key)
    values ('EMAIL', p.receiver_email, 'collection_code', 'ur',
      jsonb_build_object('awb', p.awb, 'code', v_code, 'place', place,
        'cod', case when p.cod_amount_minor > 0
                    then p.currency || ' ' || to_char(p.cod_amount_minor / 100.0, 'FM999,999,990') else '0' end),
      'collection_code:' || p.id::text || ':' || extract(epoch from now())::bigint::text);
  end if;
  insert into public.parcel_events (parcel_id, event_type, node_id, actor_id, occurred_at)
  values (p.id, 'ready_for_collection', p_node, (select auth.uid()), now());
  return jsonb_build_object('emailed', p.receiver_email is not null, 'cod_minor', p.cod_amount_minor);
end $$;

-- Staff hand the parcel over against the buyer's code, with a photo and the receiver's name.
create function public.collect_at_counter(
  p_node uuid, p_awb text, p_code text, p_receiver_name text, p_photo_path text
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  p public.parcels%rowtype;
  c private.collection_codes%rowtype;
begin
  if not private.works_at(p_node) then
    raise exception 'NOT_STAFF_AT_THIS_NODE' using errcode = 'insufficient_privilege';
  end if;
  select * into p from public.parcels where awb = upper(trim(p_awb)) for update;
  if not found then raise exception 'AWB_NOT_FOUND' using errcode = 'no_data_found'; end if;
  if p.state <> 'DEST_HUB' or p.current_node_id is distinct from p_node then
    raise exception 'NOT_WAITING_HERE' using errcode = 'check_violation';
  end if;
  select * into c from private.collection_codes where parcel_id = p.id for update;
  if not found then return 'no_code'; end if;
  if c.used_at is not null then return 'used'; end if;
  if c.failed_attempts >= 5 then return 'locked'; end if;
  if c.expires_at < now() then return 'expired'; end if;
  if p_code is null or trim(p_code) <> c.code then
    update private.collection_codes set failed_attempts = failed_attempts + 1 where parcel_id = p.id;
    return 'wrong_code';
  end if;
  if p_receiver_name is null or length(trim(p_receiver_name)) not between 2 and 80 then return 'name'; end if;
  if p_photo_path is null or p_photo_path not like p.id::text || '/%'
     or not exists (select 1 from storage.objects where bucket_id = 'pod-photos' and name = p_photo_path) then
    return 'photo';
  end if;
  update private.collection_codes set used_at = now() where parcel_id = p.id;
  update public.parcels
  set state = 'DELIVERED', pod_method = 'COUNTER_OTP', pod_photo_path = p_photo_path,
      pod_receiver_name = trim(p_receiver_name), delivered_at = now()
  where id = p.id;
  insert into public.parcel_events (parcel_id, event_type, from_state, to_state, node_id, actor_id, occurred_at)
  values (p.id, 'collected_at_counter', 'DEST_HUB', 'DELIVERED', p_node, (select auth.uid()), now());
  return 'ok';
end $$;

-- Parcels waiting for collection at a node, newest first (no codes shown to staff).
create function public.counter_collections(p_node uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.can_work_node(p_node) then
    raise exception 'NOT_STAFF_AT_THIS_NODE' using errcode = 'insufficient_privilege';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', p.id, 'awb', p.awb, 'name', p.receiver_name, 'cod_minor', p.cod_amount_minor,
      'has_email', p.receiver_email is not null,
      'code_sent_at', c.issued_at, 'expires_at', c.expires_at,
      'locked', coalesce(c.failed_attempts, 0) >= 5) order by p.updated_at desc)
    from public.parcels p
    left join private.collection_codes c on c.parcel_id = p.id and c.used_at is null
    where p.state = 'DEST_HUB' and p.current_node_id = p_node), '[]'::jsonb);
end $$;

-- Buyer link: show the collection code and place while the parcel waits at the counter.
create or replace function public.buyer_link_view(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  l public.buyer_links;
  p public.parcels;
  shop text;
  city text;
  c private.collection_codes%rowtype;
  place text;
begin
  l := private.buyer_link_row(p_token);
  select * into p from public.parcels where id = l.parcel_id;
  select business_name into shop from public.sellers where id = p.seller_id;
  select name into city from public.cities where id = p.receiver_city_id;
  if l.opened_at is null then
    update public.buyer_links set opened_at = now() where parcel_id = l.parcel_id;
  end if;
  select * into c from private.collection_codes
  where parcel_id = p.id and used_at is null and expires_at > now() and failed_attempts < 5;
  if found and p.state = 'DEST_HUB' then
    select n.name || coalesce(', ' || ci.name, '') into place
    from public.nodes n left join public.cities ci on ci.id = n.city_id where n.id = c.node_id;
  else
    c := null;
  end if;
  return jsonb_build_object(
    'awb', p.awb, 'shop', shop, 'name', p.receiver_name, 'address', p.receiver_address,
    'city', city, 'cod_minor', p.cod_amount_minor, 'currency', p.currency,
    'stage', case
      when p.state = 'CANCELLED' then 'cancelled'
      when p.state in ('DELIVERED') then 'delivered'
      when p.state in ('RTO_INITIATED', 'RTO_DELIVERED', 'LOST_DAMAGED') then 'closed'
      when p.state in ('BOOKED', 'CONFIRMED', 'PICKUP_FAILED') then 'booked'
      else 'on_the_way' end,
    'confirmed', l.confirmed_at is not null, 'pin', l.pin_lat is not null,
    'landmark', l.landmark,
    'can_change', p.state not in ('DELIVERED', 'RTO_INITIATED', 'RTO_DELIVERED', 'LOST_DAMAGED', 'CANCELLED', 'OUT_FOR_DELIVERY')
                  and l.changes < 20,
    'can_cancel', p.state in ('BOOKED', 'CONFIRMED', 'PICKUP_FAILED'),
    'collection_code', c.code,
    'collect_at', place);
end $$;

insert into public.email_templates (template, locale, subject, body) values
('collection_code', 'en', 'Raftaar Express: parcel {{awb}} is ready to collect, code {{code}}',
 E'Assalam-o-Alaikum,\n\nYour Raftaar Express parcel {{awb}} is ready to collect at {{place}}. Your collection code is {{code}}. Amount to pay at collection: {{cod}}.\n\nGive this code at the counter only when the parcel is in your hands. It works for 7 days. Raftaar Express will never ask for this code by phone.\n\n—\nRaftaar Express · https://raftaarexpress.pk\nThis is an automated message; please do not reply.'),
('collection_code', 'ur', 'Raftaar Express: پارسل {{awb}} وصولی کے لیے تیار، کوڈ {{code}}',
 E'السلام علیکم،\n\nرفتار ایکسپریس کا آپ کا پارسل {{awb}} {{place}} پر وصولی کے لیے تیار ہے۔ آپ کا وصولی کوڈ {{code}} ہے۔ وصولی پر ادا کرنے کی رقم: {{cod}}۔\n\nیہ کوڈ کاؤنٹر پر صرف تب بتائیں جب پارسل آپ کے ہاتھ میں ہو۔ یہ 7 دن کارآمد ہے۔ رفتار ایکسپریس فون پر کبھی یہ کوڈ نہیں مانگے گا۔\n\n—\nرفتار ایکسپریس · Raftaar Express\nhttps://raftaarexpress.pk\nیہ خودکار ای میل ہے، اس کا جواب نہ دیں۔ This is an automated message from Raftaar Express; please do not reply.')
on conflict (template, locale) do nothing;

revoke all on function public.ready_for_collection(uuid, text), public.collect_at_counter(uuid, text, text, text, text),
  public.counter_collections(uuid) from public, anon;
grant execute on function public.ready_for_collection(uuid, text), public.collect_at_counter(uuid, text, text, text, text),
  public.counter_collections(uuid) to authenticated;
