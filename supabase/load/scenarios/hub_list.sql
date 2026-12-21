-- Hub screen: parcels at this hub, newest first, under RLS.
begin;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c000-000000000001","role":"authenticated","aal":"aal2"}', true);
set local role authenticated;
select p.id, p.awb, p.state, p.updated_at from public.parcels p
where p.current_node_id = (select id from public.nodes where code = 'ISB-HUB-01') and p.state in ('IN_HUB', 'BOOKED', 'PICKED')
order by p.updated_at desc limit 50;
commit;
