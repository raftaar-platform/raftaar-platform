-- T-173 (founder request, 21 Dec 2026).
-- 1. Sales tax on courier services for the provinces where we have cities. Rates from public
--    sources found on 21 Dec 2026; a tax adviser should confirm before filing returns.
--    Tax is added on top of the delivery and COD fees (applies_to = service_fees),
--    by the province of the origin city.
insert into public.tax_rules (country_code, province, name, rate_bps, effective_from, source_url, notes) values
('PK', 'Punjab', 'Punjab sales tax on services (PRA)', 1600, date '2026-12-21',
 'https://assets.kpmg.com/content/dam/kpmg/pk/pdf/2025/07/A-Brief-of-Provincial-Tax-Laws-2025.pdf',
 'Standard 16% under the negative list (Finance Act 2025); only government postal/courier is tax-free. Confirm with adviser whether any reduced rate applies to courier.'),
('PK', 'ICT', 'Islamabad sales tax on services (FBR, ICTO 2001)', 1500, date '2026-12-21',
 'https://www.fbr.gov.pk/categ/islamabad-capital-territory-tax-on-services/771',
 'Courier services 15% from 1 Jul 2025 (Finance Act 2025).'),
('PK', 'Khyber Pakhtunkhwa', 'KP sales tax on services (KPRA)', 1500, date '2026-12-21',
 'https://kpra.gov.pk/',
 'Standard 15% under the KP Sales Tax on Services Act 2022. Confirm courier entry with adviser.');

-- 2. Rate card v3 as a DRAFT (founder: current rates are too low). Market check 21 Dec 2026:
--    TCS walk-in 1 kg same city Rs 530 and 0.5 kg Rs 330 incl. GST; e-commerce accounts
--    Rs 170-300 same city and Rs 230-330 intercity before tax; COD fee 1.5-2.5% (min Rs 60-80)
--    retail, 0.75-1.5% for large accounts. Prices below are before tax.
--    A second admin reviews it on /admin/pricing and switches it on (maker-checker).
do $$
declare rs uuid;
begin
  insert into public.pricing_rule_sets (country_code, version, name, status, note)
  values ('PK', 3, 'Rate card v3 (market-aligned, Dec 2026)', 'DRAFT',
          'Drafted at founder request 21 Dec 2026 after a competitor check; prices before tax.')
  returning id into rs;
  insert into public.pricing_rates (rule_set_id, service, weight_from_g, weight_to_g, base_minor,
      per_extra_kg_minor, cod_fee_bps, cod_fee_min_minor, tier)
  values
  -- sellers with an account
  (rs, 'intra_city', 0,    500,  18000, 0,     150, 6000, 'account'),
  (rs, 'intra_city', 500,  1000, 21000, 0,     150, 6000, 'account'),
  (rs, 'intra_city', 1000, 2000, 32000, 0,     150, 6000, 'account'),
  (rs, 'intra_city', 2000, 5000, 32000, 11000, 150, 6000, 'account'),
  (rs, 'inter_city', 0,    500,  25000, 0,     150, 6000, 'account'),
  (rs, 'inter_city', 500,  1000, 29000, 0,     150, 6000, 'account'),
  (rs, 'inter_city', 1000, 2000, 48000, 0,     150, 6000, 'account'),
  (rs, 'inter_city', 2000, 5000, 48000, 19000, 150, 6000, 'account'),
  -- walk-in customers at counters and home pickup
  (rs, 'intra_city', 0,    500,  25000, 0,     200, 8000, 'walk_in'),
  (rs, 'intra_city', 500,  1000, 33000, 0,     200, 8000, 'walk_in'),
  (rs, 'intra_city', 1000, 2000, 52000, 0,     200, 8000, 'walk_in'),
  (rs, 'intra_city', 2000, 5000, 52000, 15000, 200, 8000, 'walk_in'),
  (rs, 'inter_city', 0,    500,  32000, 0,     200, 8000, 'walk_in'),
  (rs, 'inter_city', 500,  1000, 42000, 0,     200, 8000, 'walk_in'),
  (rs, 'inter_city', 1000, 2000, 68000, 0,     200, 8000, 'walk_in'),
  (rs, 'inter_city', 2000, 5000, 68000, 24000, 200, 8000, 'walk_in');
end $$;
