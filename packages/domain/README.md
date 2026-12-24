# packages/domain — business rules

Pure TypeScript: no database, network or clock calls, so every rule is unit tested
(`<rule>.test.ts` next to `<rule>.ts`). The database repeats the rules that must be enforced
there; when they differ, this package and its tests are the reference.

Main files: `parcel-state` (parcel state machine), `money` and `cod-withholding` (amounts in
paisa, tax), `pricing` and `pricing-change`, `awb` (tracking numbers), `payout`, `rider-wallet`
and `wallet-override`, `dispatch` and `sort-plan`, `network` and `carrier-cost`, `load-board`,
`fulfilment`, `pilot-gate`, `kpi` and `slo`, `rto`, `incident`, `stock-count`.

Changing the state machine, money handling or proof-of-delivery rules needs a matching update
to the Product Specification Pack and a founder decision (see `CLAUDE.md`).
