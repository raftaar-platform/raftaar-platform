# apps/web/lib

Plain TypeScript used by the web screens: data mapping, input checks and screen text.
Business rules live in `packages/domain`; database rules live in `supabase/migrations`.

- `shared/` — helpers every screen uses (money, Pakistan time, id checks). Look here first
  and add here instead of copying a helper into a feature file.
- `<feature>.ts` — one file per feature (e.g. `load-board.ts`, `fulfilment.ts`), with its
  test next to it (`<feature>.test.ts`) and its screen text in `<feature>-text.ts` when long.
- `supabase/` — server and browser clients.

Planned (T-500 series): move feature files into folders by area — `hub/`, `seller/`,
`rider/`, `admin/`, `public/` — one pull request per area.
