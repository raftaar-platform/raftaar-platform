-- T-052: COD limit per parcel for each risk tier (founder, 30 Nov 2026: "follow the competitors
-- and the standard"). A single parcel can never exceed the rider cash cap of Rs 30,000 (ADR 0007),
-- which is also the Leopards per-order COD ceiling. Market: Pakistan Post doorstep max Rs 50,000;
-- TCS starts new COD accounts at Rs 25,000-50,000. Higher values: split the order or prepay.
update public.seller_risk_tiers set cod_limit_minor = 3000000, updated_at = now(),
  description = 'Established seller with a clean record' where tier = 'A';
update public.seller_risk_tiers set cod_limit_minor = 2000000, updated_at = now(),
  description = 'Standard seller' where tier = 'B';
update public.seller_risk_tiers set cod_limit_minor = 1000000, updated_at = now(),
  description = 'New seller or higher risk' where tier = 'C';
alter table public.seller_risk_tiers add constraint seller_risk_tiers_within_rider_cap
  check (cod_limit_minor <= 3000000);
