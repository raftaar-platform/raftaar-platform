-- T-167: public delivery counter for the website. Returns one number only: how many parcels
-- have been delivered. No parcel, customer or rider data leaves the database.
create function public.public_delivery_count()
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select count(*) from public.parcels where state = 'DELIVERED' and delivered_at is not null;
$$;

revoke all on function public.public_delivery_count() from public;
grant execute on function public.public_delivery_count() to anon, authenticated;
