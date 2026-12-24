-- T-074 (customers, ADR 0038): a company-level liability for customer referral credit.
alter type public.ledger_account_type add value if not exists 'CUSTOMER_CREDIT';
