-- T-061: sellers drop parcels at a counter (FL-28).
--
-- Counter staff scan a seller's labels; each parcel that is still waiting for pickup
-- (BOOKED, CONFIRMED or PICKUP_FAILED) is taken in at that outlet and moves to IN_HUB there,
-- using existing edges only (PICKUP_FAILED -> CONFIRMED -> PICKED -> IN_HUB). Parcels from the
-- walk-in account, parcels already moving, and unknown AWBs are refused one by one. One drop-off
-- receipt per seller per scan batch, and the seller owner gets an email listing the count.
-- No money change (seller parcels are charged at delivery as before).

create table public.seller_dropoffs (
  id          uuid primary key default gen_random_uuid(),
  receipt_no  bigint generated always as identity unique,
  node_id     uuid not null references public.nodes (id),
  seller_id   uuid not null references public.sellers (id),
  awbs        text[] not null check (cardinality(awbs) between 1 and 200),
  taken_by    uuid not null references public.profiles (id),
  created_at  timestamptz not null default now()
);
create index seller_dropoffs_seller_idx on public.seller_dropoffs (seller_id, created_at desc);
alter table public.seller_dropoffs enable row level security;
create policy seller_dropoffs_read on public.seller_dropoffs for select to authenticated using (
  seller_id in (select private.my_seller_ids()) or node_id in (select private.my_node_ids())
  or (select private.is_admin())
);
revoke all on public.seller_dropoffs from anon, authenticated;
grant select on public.seller_dropoffs to authenticated;
create trigger seller_dropoffs_append_only before update or delete on public.seller_dropoffs
  for each row execute function private.forbid_update_delete();

insert into public.email_templates (template, locale, subject, body) values
('seller_dropoff', 'en', 'We received {{count}} parcels at {{node}}',
 E'Assalam-o-Alaikum,\n\nWe received {{count}} of your parcels at our {{node}} counter ({{city}}). Drop-off receipt {{receipt}}.\n\nTracking numbers:\n{{awbs}}\n\nThey are now with Raftaar Express and on their way. You can follow them in your seller account:\n{{link}}\n\n—\nRaftaar Express · https://raftaarexpress.pk\nThis is an automated message; please do not reply.'),
('seller_dropoff', 'ur', 'Raftaar Express: {{node}} پر آپ کے {{count}} پارسل وصول ہو گئے',
 E'السلام علیکم،\n\nہمارے {{node}} کاؤنٹر ({{city}}) پر آپ کے {{count}} پارسل وصول ہو گئے ہیں۔ رسید نمبر {{receipt}}۔\n\nٹریکنگ نمبر:\n{{awbs}}\n\nاب یہ رفتار ایکسپریس کے پاس ہیں اور روانہ ہو رہے ہیں۔ اپنے سیلر اکاؤنٹ میں دیکھیں:\n{{link}}\n\n—\nرفتار ایکسپریس · Raftaar Express\nhttps://raftaarexpress.pk\nیہ خودکار ای میل ہے، اس کا جواب نہ دیں۔ This is an automated message from Raftaar Express; please do not reply.');

create function public.counter_dropoff(p_node uuid, p_awbs text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  a text;
  p public.parcels;
  rows jsonb := '[]'::jsonb;
  receipts jsonb := '[]'::jsonb;
  steps public.parcel_state[];
  s public.parcel_state;
  dest uuid;
  grp record;
  rec public.seller_dropoffs;
  owner public.profiles;
  st public.email_settings;
  node_code text;
  node_city text;
  dropped jsonb := '[]'::jsonb;
begin
  if not private.can_work_node(p_node) then
    raise exception 'NOT_STAFF_AT_THIS_NODE' using errcode = 'insufficient_privilege';
  end if;
  if p_awbs is null or cardinality(p_awbs) = 0 or cardinality(p_awbs) > 200 then
    raise exception 'ONE_TO_200_PARCELS' using errcode = 'check_violation';
  end if;

  foreach a in array (select array_agg(distinct upper(btrim(x))) from unnest(p_awbs) x) loop
    p := null;
    begin
      select * into p from public.parcels where awb = a for update;
      if not found then
        raise exception 'NOT_FOUND';
      end if;
      if exists (select 1 from public.sellers where id = p.seller_id and is_walk_in) then
        raise exception 'NOT_A_SELLER_PARCEL';
      end if;
      steps := case p.state
        when 'BOOKED' then array['CONFIRMED', 'PICKED', 'IN_HUB']::public.parcel_state[]
        when 'CONFIRMED' then array['PICKED', 'IN_HUB']::public.parcel_state[]
        when 'PICKUP_FAILED' then array['CONFIRMED', 'PICKED', 'IN_HUB']::public.parcel_state[]
        else null end;
      if steps is null then
        raise exception 'NOT_WAITING_FOR_PICKUP:%', p.state;
      end if;
      dest := coalesce(p.destination_node_id, private.delivery_node_for_city(p.receiver_city_id));
      update public.parcels
      set origin_node_id = coalesce(origin_node_id, p_node), destination_node_id = dest, current_node_id = p_node
      where id = p.id;
      foreach s in array steps loop
        update public.parcels set state = s where id = p.id;
      end loop;
      insert into public.parcel_events (parcel_id, event_type, from_state, to_state, node_id, actor_id, occurred_at)
      values (p.id, 'seller_dropoff', p.state, 'IN_HUB', p_node, me, now());
      dropped := dropped || jsonb_build_object('seller_id', p.seller_id, 'awb', a);
      rows := rows || jsonb_build_object('awb', a, 'ok', true, 'seller_id', p.seller_id);
    exception when others then
      rows := rows || jsonb_build_object('awb', a, 'ok', false, 'error', split_part(sqlerrm, ':', 1), 'state', p.state);
    end;
  end loop;

  select * into st from public.email_settings where id;
  select n.code, c.name into node_code, node_city from public.nodes n join public.cities c on c.id = n.city_id where n.id = p_node;
  for grp in
    select (e ->> 'seller_id')::uuid as seller_id, array_agg(e ->> 'awb' order by e ->> 'awb') as awbs
    from jsonb_array_elements(dropped) e group by 1
  loop
    insert into public.seller_dropoffs (node_id, seller_id, awbs, taken_by)
    values (p_node, grp.seller_id, grp.awbs, me) returning * into rec;
    receipts := receipts || jsonb_build_object('receipt_no', rec.receipt_no, 'seller_id', grp.seller_id,
      'seller', (select business_name from public.sellers where id = grp.seller_id), 'count', cardinality(grp.awbs));
    select pr.* into owner from public.profiles pr join public.role_assignments ra on ra.profile_id = pr.id
    where ra.seller_id = grp.seller_id and ra.role = 'seller_owner' and ra.revoked_at is null limit 1;
    if owner.email is not null then
      insert into public.notifications (channel, recipient_id, recipient_email, template, locale, payload, dedupe_key)
      values ('EMAIL', owner.id, owner.email, 'seller_dropoff', coalesce(owner.preferred_locale, 'ur'),
        jsonb_build_object('count', cardinality(grp.awbs), 'node', node_code, 'city', node_city,
          'receipt', 'RXD-' || lpad(rec.receipt_no::text, 6, '0'), 'awbs', array_to_string(grp.awbs, E'\n'),
          'link', st.app_url || '/seller/parcels'),
        'seller_dropoff:' || rec.id::text);
    end if;
    insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
    values (me, 'seller_dropoff', 'seller', grp.seller_id::text,
      jsonb_build_object('node', p_node, 'count', cardinality(grp.awbs), 'receipt_no', rec.receipt_no));
  end loop;
  return jsonb_build_object('rows', rows, 'receipts', receipts);
end $$;

-- Drop-off receipt for printing: staff of that outlet, the seller's own people, or admins.
create function public.dropoff_receipt(p_receipt_no bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  d public.seller_dropoffs;
begin
  select * into d from public.seller_dropoffs where receipt_no = p_receipt_no;
  if not found or not (private.can_work_node(d.node_id) or d.seller_id in (select private.my_seller_ids())) then
    raise exception 'NOT_FOUND' using errcode = 'check_violation';
  end if;
  return jsonb_build_object('receipt_no', d.receipt_no, 'at', d.created_at, 'awbs', to_jsonb(d.awbs),
    'seller', (select business_name from public.sellers where id = d.seller_id),
    'node', (select code from public.nodes where id = d.node_id),
    'city', (select c.name from public.nodes n join public.cities c on c.id = n.city_id where n.id = d.node_id),
    'taken_by', (select full_name from public.profiles where id = d.taken_by));
end $$;

revoke all on function public.counter_dropoff(uuid, text[]) from public, anon;
revoke all on function public.dropoff_receipt(bigint) from public, anon;
grant execute on function public.counter_dropoff(uuid, text[]) to authenticated;
grant execute on function public.dropoff_receipt(bigint) to authenticated;
