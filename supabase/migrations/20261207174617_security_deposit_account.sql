-- T-146 (ADR 0019): refundable security deposits held for partners and freelance riders (a liability).
alter type public.ledger_account_type add value if not exists 'SECURITY_DEPOSIT';
