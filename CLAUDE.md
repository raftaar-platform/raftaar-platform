# Repository rules for AI assistants

Read README.md, CONTRIBUTING.md and SECURITY.md before changing code. Additionally:

- Never write secrets, keys, bank details or real customer data into any file, test or
  fixture. Use obviously fake values (e.g. `photo-1`, `Ahmed`).
- Business rules belong in `packages/domain` with tests; keep it free of I/O.
- Do not add a dependency without stating why in the PR. Pin exact versions.
- Do not change the parcel state machine, money handling or proof-of-delivery rules
  without a matching update to the Product Specification Pack and a founder decision.
- Work on a `T-0xx/...` branch and open a pull request; never push to `main`.
