# ADR 0006: One web app first (installable PWA); native apps later

- Status: Accepted (founder decision, 30 Nov 2026)
- Supersedes: the Expo rider app in the original plan (T-062) for Release 1

## Decision

Release 1 ships **one Next.js web app** (`apps/web`) on Vercel, with an area per role:
seller portal, counter, hub, rider, admin, plus public tracking. Riders and hub staff
install it to the home screen as a Progressive Web App (PWA).

Everything built so far stays as it is: the database, business rules
(`packages/domain`), tests and the progress-video tool are app-agnostic.

## How the rider and hub needs are met on the web

| Need                               | Web approach                                                                              |
| ---------------------------------- | ----------------------------------------------------------------------------------------- |
| Offline work                       | Service worker + IndexedDB outbox, synced through `submit_offline_events` (already built) |
| Proof-of-delivery photo, documents | Camera through the browser file/camera input                                              |
| Location for dispatch              | Geolocation API while the app is open (`rider_heartbeat`)                                 |
| Barcode / AWB scanning             | Camera scanning in the browser                                                            |
| Notifications                      | Email now (ADR 0005); Web Push on Android and on iPhone when installed                    |
| Label printing at counters         | Browser print dialog; Bluetooth printers later if needed                                  |

## Known limits (accepted for the pilot)

- No location tracking while the app is closed or the screen is off; riders keep the
  app open on shift. Dispatch already treats stale locations as offline.
- iPhone can clear offline storage of an unused web app; the outbox syncs often.
- If the pilot shows these limits hurt, a native app (Expo) can be added later. It
  reuses `packages/domain` and the same database functions, so no rework is lost.

## Consequences

- One codebase, one deployment, faster delivery, no app-store review for the pilot.
- Task sheet: T-062 becomes the rider PWA shell; counter (T-059) and hub (T-130) are
  areas of the same web app.
