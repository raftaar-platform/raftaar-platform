# Dependency register (T-015)

Every outside package we use, pinned to an exact version. The founders' rule: "ہم نے کسی پر ڈیپینڈ نہیں رہنا" (we must not depend on anyone). So each row says why we need it, its licence, and whether we keep our own copy.

- **Fork status:** nothing is forked yet. Mirroring a package into the Raftaar GitHub organisation needs founder approval (it adds upkeep). The lock file (`pnpm-lock.yaml`) already pins every sub-dependency by checksum, and new releases are only accepted after 3 days (`minimumReleaseAge`).
- **Check:** `node scripts/check-dependencies.mjs` runs inside `pnpm check` and fails if a package.json names a dependency that has no row here.

| Package                | Version | Licence                     | Used in                        | Why                                                                                                                                       |
| ---------------------- | ------- | --------------------------- | ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| next                   | 16.4.6  | MIT                         | apps/web                       | Web framework: pages, routing, installable app, image and font optimisation (ADR 0006)                                                    |
| react                  | 19.3.1  | MIT                         | apps/web, tools/progress-video | Screen components; required by Next.js and Remotion                                                                                       |
| react-dom              | 19.3.1  | MIT                         | apps/web, tools/progress-video | Renders React in the browser                                                                                                              |
| @opennextjs/cloudflare | 1.20.19 | MIT                         | apps/web                       | Runs the Next.js app on free Cloudflare Workers hosting (T-081)                                                                           |
| wrangler               | 4.170.0 | MIT OR Apache-2.0           | apps/web                       | Cloudflare command line: local preview and deploy from GitHub Actions (T-081)                                                             |
| @supabase/supabase-js  | 2.120.0 | MIT                         | apps/web                       | Talks to our Supabase database and login service (T-050)                                                                                  |
| qrcode-generator       | 2.0.4   | MIT                         | apps/web                       | QR code on shipping labels so phone cameras open tracking (T-058); no dependencies, tiny, ISO/IEC 18004; Code 128 is our own small module |
| @supabase/ssr          | 0.12.7  | MIT                         | apps/web                       | Keeps the login session in secure cookies for server-rendered pages (T-050)                                                               |
| @types/react           | 19.3.3  | MIT                         | apps/web, tools/progress-video | Types for strict TypeScript                                                                                                               |
| @types/react-dom       | 19.3.0  | MIT                         | apps/web                       | Types for strict TypeScript                                                                                                               |
| zod                    | 4.6.7   | MIT                         | packages/schemas               | Input checks shared by every form (T-034, PR #33)                                                                                         |
| remotion               | 4.0.548 | Remotion licence (see note) | tools/progress-video           | Renders the build-in-public videos (ADR 0003)                                                                                             |
| @remotion/cli          | 4.0.548 | Remotion licence (see note) | tools/progress-video           | Command line renderer for those videos                                                                                                    |
| @remotion/media-utils  | 4.0.548 | MIT                         | tools/progress-video           | Reads audio length for the voiceover                                                                                                      |
| typescript             | 5.9.3   | Apache-2.0                  | root                           | Strict typing for all code                                                                                                                |
| @types/node            | 22.20.7 | MIT                         | root                           | Node.js types for scripts and tests                                                                                                       |
| eslint                 | 9.39.1  | MIT                         | root                           | Code quality checks in CI                                                                                                                 |
| @eslint/js             | 9.39.5  | MIT                         | root                           | ESLint's recommended rules                                                                                                                |
| typescript-eslint      | 8.74.0  | MIT                         | root                           | ESLint rules for TypeScript (strict)                                                                                                      |
| eslint-config-prettier | 10.1.9  | MIT                         | root                           | Stops ESLint and Prettier fighting over formatting                                                                                        |
| prettier               | 3.10.1  | MIT                         | root                           | One code format for everyone                                                                                                              |
| turbo                  | 2.11.13 | MIT                         | root                           | Runs build and test tasks across the monorepo                                                                                             |
| vitest                 | 4.1.12  | MIT                         | root                           | Unit tests                                                                                                                                |
| @vitest/coverage-v8    | 4.1.12  | MIT                         | root                           | Test coverage, so CI can enforce 100% on business rules (PR #29)                                                                          |

## Licence notes

- **Remotion** is free for individuals and for companies with **up to 3 employees**; bigger for-profit companies need a paid company licence. It is used only for our progress videos, not in the product. When Raftaar has more than 3 employees, buy the licence or move the videos to another tool. Founder to note.
- Everything else is MIT or Apache-2.0: free for commercial use, keep the copyright notice.

## Bundled font files (not npm dependencies)

| File                                                                  | Source                                                       | Licence                                  | Why                                                                                                 |
| --------------------------------------------------------------------- | ------------------------------------------------------------ | ---------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `apps/web/app/fonts/noto-nastaliq-urdu-arabic-{500,700}-normal.woff2` | `@fontsource/noto-nastaliq-urdu` 5.3.0, Arabic-script subset | SIL OFL 1.1 (`OFL-NotoNastaliqUrdu.txt`) | Urdu letters only, so English words inside Urdu use Inter instead of the font's serif Latin (T-101) |
