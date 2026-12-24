-- T-577 slice 1: a new role for walking couriers (nearby residents who deliver on foot).
-- Its own migration: a new enum value cannot be used in the same transaction that adds it.
alter type public.app_role add value if not exists 'walker';
