# ADR 0043: Second country — start with a diaspora cross-border product, not domestic delivery

- Status: Proposed (founder decision needed)
- Date: 24 December 2026
- Task: T-305 (slice 1)
- Research: [docs/research/second-country-ksa-uae.md](../research/second-country-ksa-uae.md)

Number note: 0042 is left for the community-carrier ADR (T-300) being written in parallel.

## Context

T-305 asks for second-country readiness for Saudi Arabia and the UAE: regional deployment,
Arabic UI and VAT rules. The research found that:

- Domestic parcel delivery needs a TGA licence in Saudi Arabia and an Emirates Post courier
  licence in the UAE (AED 100,000 + VAT, owner listed as a UAE national).
- E-invoicing is mandatory (ZATCA phase 2) or starting in 2027 (UAE ASP model).
- Cash is a minority of Saudi retail payments (e-payments 85% in 2025).
- Supabase has no Gulf region; both data laws condition transfers abroad, and Pakistan is not on
  any adequacy list found.
- The Pakistani diaspora in KSA and UAE is large (USD 18.6 bn of remittances in 2025-26).

## Decision (proposed)

1. **Phase A first:** a cross-border product for Gulf-based Pakistanis paying in SAR/AED by card
   or wallet, for delivery inside Pakistan by our existing network. No Gulf delivery licence and
   no Arabic UI needed.
2. **Phase B later:** partner-delivered Gulf marketplace, using licensed local carriers, with
   e-invoicing through a certified provider, National Address / Makani capture and an `ar`
   locale.
3. **Phase C only on proven volume:** our own domestic delivery with local licences.
4. **Architecture now, without shipping anything to the Gulf:**
   - Country-pluggable tax and invoice module (rates, document formats, provider connectors).
   - Payment-provider interface beside the COD ledger.
   - Per-country address validation in `packages/domain`.
   - Gulf personal data in a separate project in an adequate location (for example Frankfurt)
     with transfer contracts and a risk assessment; self-host in AWS Bahrain/UAE only if required.
   - Arabic as a third locale reusing the Urdu RTL layout, with a Naskh font and its own line
     height so Urdu is unaffected.

## Consequences

- Fastest revenue path with the least legal exposure; the Pakistani network does the delivery.
- No Gulf operations data in our current Pakistani database.
- Phase B/C still need paid local legal advice before any commitment; this ADR does not replace
  it.
- No code changes in this slice; implementation tasks are added to the task sheet after the
  founder approves.
