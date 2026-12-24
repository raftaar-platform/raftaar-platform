-- T-309 (ADR 0036): ledger accounts for seller fulfilment. Own migration because a new enum
-- value cannot be used in the same transaction that adds it.
alter type public.ledger_account_type add value if not exists 'SELLER_PREPAID';
alter type public.ledger_account_type add value if not exists 'FULFILMENT_REVENUE';
