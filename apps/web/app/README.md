# apps/web/app — screens

One folder per URL (Next.js App Router). A folder's `page.tsx` is the screen, `actions.ts`
holds its server actions (form submits), `layout.tsx` wraps the screens below it.

| Folder                                                                                                                                                                     | Who uses it                                                                                              |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `page.tsx`, `about`, `cities`, `rates`, `track`, `careers`, `guides`, `newsroom`, `press`, `investors`, `our-story`, `contact`, `faq`, `privacy`, `terms`, `join`, `apply` | Public website                                                                                           |
| `send`, `b`, `m`, `c`                                                                                                                                                      | Public links sent to people: customer booking, carrier load board, manifest handover, buyer confirmation |
| `login`, `staff`                                                                                                                                                           | Sign-in and staff accounts                                                                               |
| `seller`                                                                                                                                                                   | Seller portal                                                                                            |
| `counter`                                                                                                                                                                  | Outlet counter                                                                                           |
| `hub`                                                                                                                                                                      | Hub floor (arrivals, sorting, crates, manifests, load board, seller stock)                               |
| `rider`                                                                                                                                                                    | Rider app                                                                                                |
| `cash`                                                                                                                                                                     | Cash desk and bank deposits                                                                              |
| `admin`                                                                                                                                                                    | Admin and finance                                                                                        |
| `design`                                                                                                                                                                   | Design gallery (internal)                                                                                |
| `api`                                                                                                                                                                      | Small server endpoints                                                                                   |

Rules: every internal page signs the person in (CI checks this, `test/route-guards.test.ts`);
hub screens start with `openHubPage()` from `lib/hub/hub-page.ts`; helpers go in `lib/`,
business rules in `packages/domain`.
