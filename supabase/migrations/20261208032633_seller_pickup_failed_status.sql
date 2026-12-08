-- T-063: a rider can record that a whole seller pickup failed (seller closed, not ready, ...).
alter type public.seller_pickup_status add value if not exists 'FAILED';
