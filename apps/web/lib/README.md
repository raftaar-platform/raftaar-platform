# apps/web/lib

Plain TypeScript used by the web screens: data mapping, input checks and screen text.
Business rules live in `packages/domain`; database rules live in `supabase/migrations`.

One folder per area of the business. Each folder has a README saying what is in it.

| Folder      | What is in it                                                            |
| ----------- | ------------------------------------------------------------------------ |
| `shared/`   | Helpers every screen uses — look here first, add here instead of copying |
| `public/`   | Public website pages and forms                                           |
| `booking/`  | Booking, editing and labelling parcels                                   |
| `seller/`   | Seller dashboard, onboarding, payouts, fulfilment                        |
| `hub/`      | Hub floor work, linehaul, load board, cash desk                          |
| `counter/`  | Outlet counters                                                          |
| `rider/`    | Rider app                                                                |
| `admin/`    | Admin and finance                                                        |
| `staff/`    | Staff sign-in, devices, settings, SOPs                                   |
| `supabase/` | Server and browser database clients                                      |

Rules: one file per feature (`<feature>.ts`), its test beside it (`<feature>.test.ts`), long
screen text in `<feature>-text.ts`. Business rules go to `packages/domain`.
