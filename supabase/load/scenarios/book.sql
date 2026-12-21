-- One booking (writes the parcel, its event, the email and the outbox rows).
\set k random(1, 200)
begin;
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-b000-' || lpad(:k::text, 12, '0'), 'role', 'authenticated', 'aal', 'aal1')::text, true);
set local role authenticated;
select public.book_parcel('Ahmed Load', '+923001234567', 'House 1, Street 2, Rawalpindi', (select id from public.cities where name = 'Rawalpindi'), 1200, 150000, 0, gen_random_uuid()::text);
commit;
