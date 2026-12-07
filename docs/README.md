# Engineering handbook: start here

For reviewers, investors' technical teams and new developers. Read in this order; each
document is short and points to the code or test that proves it.

## 1. What the system is

| Document                             | Answers                                                                  |
| ------------------------------------ | ------------------------------------------------------------------------ |
| [`../README.md`](../README.md)       | What Raftaar Express is, repo layout, how to run it                      |
| [`architecture.md`](architecture.md) | Layers, where each kind of code goes, request flow, conventions          |
| [`system-map/`](system-map)          | Every feature: screens, database functions, flow diagram, failures, KPIs |
| [`adr/`](adr)                        | Every significant decision, with the reason and the alternatives         |
| [`rpc-register.md`](rpc-register.md) | Every privileged database function: who may call it, what it checks      |
| [`pricing/`](pricing)                | How prices are set and approved                                          |

## 2. How it is kept safe

| Document                                               | Answers                                                    |
| ------------------------------------------------------ | ---------------------------------------------------------- |
| [`../SECURITY.md`](../SECURITY.md)                     | Core rules, where secrets live, known limits, reporting    |
| [`security/threat-model.md`](security/threat-model.md) | What could go wrong (STRIDE) and what stops it             |
| [`security/controls.md`](security/controls.md)         | Controls mapped to OWASP ASVS and the OWASP Top 10, status |
| [`db-audit.md`](db-audit.md)                           | Audit of the inherited database and what was fixed         |
| [`dependencies.md`](dependencies.md)                   | Every dependency and why it is needed                      |

## 3. How it is run (DevOps)

| Runbook                                                              | Use when                                        |
| -------------------------------------------------------------------- | ----------------------------------------------- |
| [`runbooks/environments.md`](runbooks/environments.md)               | Setting up a laptop; which environment is which |
| [`runbooks/deploy-and-rollback.md`](runbooks/deploy-and-rollback.md) | Shipping a change; undoing a bad one            |
| [`runbooks/incident-response.md`](runbooks/incident-response.md)     | Something is broken, leaked or wrong with money |
| [`runbooks/access-and-secrets.md`](runbooks/access-and-secrets.md)   | Someone joins or leaves; rotating a key         |
| [`runbooks/restore-backup.md`](runbooks/restore-backup.md)           | Restoring the nightly encrypted backup          |

## 4. How work is done

| Document                                   | Answers                                     |
| ------------------------------------------ | ------------------------------------------- |
| [`../CONTRIBUTING.md`](../CONTRIBUTING.md) | Branches, pull requests, definition of done |
| [`phase-0-review.md`](phase-0-review.md)   | Phase 0 gate: what was delivered and proven |

## Evidence at a glance (1 Dec 2026)

- Row Level Security on 53 of 53 public tables; 41 privileged functions, all with a pinned
  `search_path`, all listed in the RPC register.
- 20 SQL test suites run on every pull request against a fresh database and the live schema
  (each rolls back); unit tests for every rule in `packages/domain`, `packages/schemas` and the
  web app.
- Every pull request: dependency vulnerability audit, lint, format, typecheck, tests,
  production build, full-history secret scan.
