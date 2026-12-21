-- Price quote while booking.
\set k random(1, 200)
\set w random(100, 5000)
begin;
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-b000-' || lpad(:k::text, 12, '0'), 'role', 'authenticated', 'aal', 'aal1')::text, true);
set local role authenticated;
select public.quote_price('inter_city', (select id from public.cities where name = 'Islamabad'), (select id from public.cities where name = 'Rawalpindi'), :w, 100000, 0);
commit;
