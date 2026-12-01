-- T-105 follow-up: row security decides which rows; this grant lets signed-in users read at all.
grant select on public.seller_pickups, public.seller_pickup_parcels to authenticated;
