# lib/shared

Helpers every screen uses: money and time format, AWB input, barcode and camera scanning, voice prompts, offline outbox, status labels, ISO dates, stale-deploy check.

Each `<name>.ts` has its test next to it as `<name>.test.ts`; long screen text sits in
`<name>-text.ts`. Business rules belong in `packages/domain`, not here.
