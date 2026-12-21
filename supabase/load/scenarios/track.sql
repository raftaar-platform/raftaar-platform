-- Public tracking page: anyone, random parcel, random caller IP.
\set n random(1, 300000)
begin;
select set_config('request.headers', '{"cf-connecting-ip":"10.' || (:n % 200) || '.' || (:n % 251) || '.' || (:n % 97) || '"}', true);
set local role anon;
select public.track_parcel((select awb from public.load_awbs where n = :n));
commit;
