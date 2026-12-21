-- Seller portal search by AWB fragment or receiver name, under RLS.
\set k random(1, 200)
\set n random(1, 300000)
begin;
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-b000-' || lpad(:k::text, 12, '0'), 'role', 'authenticated', 'aal', 'aal1')::text, true);
set local role authenticated;
select p.id, p.awb, p.state from public.parcels p
where p.seller_id = any (array(select id from public.sellers))
  and (p.awb ilike '%' || lpad(:n::text, 9, '0') || '%' or p.receiver_name ilike '%Ahmed ' || :n || '%')
order by p.created_at desc limit 26;
commit;
