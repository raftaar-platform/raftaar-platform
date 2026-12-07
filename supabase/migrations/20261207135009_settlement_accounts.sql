-- T-143 step 1 (ADR 0016): ledger account types for partner settlement.
alter type public.ledger_account_type add value if not exists 'PARTNER_PAYABLE';
alter type public.ledger_account_type add value if not exists 'COMMISSION_EXPENSE';
alter type public.ledger_account_type add value if not exists 'SUSPENSE';
alter type public.ledger_account_type add value if not exists 'DEFERRED_INCOME';
alter type public.ledger_account_type add value if not exists 'PARTNER_FEE_INCOME';
