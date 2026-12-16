-- T-141: expense account for dispute compensation (founder decision 16 Dec 2026, ADR 0027).
alter type public.ledger_account_type add value if not exists 'COMPENSATION_EXPENSE';
