-- T-138 (ADR 0024, founder decision 16 Dec 2026): new proof method for counter collection.
-- Kept in its own migration: a new enum value cannot be used in the same transaction.
alter type public.pod_method add value if not exists 'COUNTER_OTP';
