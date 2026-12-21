-- Seller portal parcel list (same query as /seller/parcels), first page, under RLS.
\set k random(1, 200)
begin;
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-b000-' || lpad(:k::text, 12, '0'), 'role', 'authenticated', 'aal', 'aal1')::text, true);
set local role authenticated;
select p.id, p.awb, p.state, p.receiver_name, p.cod_amount_minor, p.created_at, c.name
from public.parcels p left join public.cities c on c.id = p.receiver_city_id
where p.seller_id = any (array(select id from public.sellers))
order by p.created_at desc limit 26;
commit;
