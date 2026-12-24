-- T-074: ledger account for referral rewards (own migration: new enum values cannot be used in the
-- transaction that adds them).
alter type public.ledger_account_type add value if not exists 'REFERRAL_EXPENSE';
