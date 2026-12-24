## Task

T-0xx — <title> (link the task-sheet row and the FL flow)

## What changed

## How it was tested

- [ ] `pnpm check` passes locally
- [ ] New business rules have unit tests
- [ ] The feature's page in `docs/system-map/` is updated (screens, functions, flow, failures, KPIs)

## Accessibility (screen PRs; see docs/ux/accessibility-checklist.md)

- [ ] Tap targets at least 44 px (48 px for rider and counter screens); icon + text on actions
- [ ] Text contrast 4.5:1 (3:1 large); checked at 390 px wide in Urdu and English
- [ ] Every field has a visible label; errors say what to do; keyboard and screen reader work
- [ ] axe check run on new pages (0 serious or critical)

## Security checklist

- [ ] No secrets, keys, bank details or customer data in code, tests or fixtures
- [ ] New tables have RLS enabled with explicit policies
- [ ] New dependencies are pinned and justified below

## Dependencies added (if any)

## Public update

<!-- Used in the build-in-public video. Plain words for customers; no code, file names,
     database or security details. Delete this section to skip the video.
     Hook: the first 2 seconds, a question or pain point (max 60 characters).
     CTA: one action for the viewer (optional; default "Follow for update N").
     Voiceover: Urdu narration in Urdu script, one line, max 240 characters (~15 s). -->

Headline:
Hook:
CTA:
Voiceover:

-
-
-

## Public update (Urdu)

<!-- The Urdu video (T-096): the same story in Urdu script, proofread. Headline, Hook and at
     least one bullet are needed, otherwise only the English video is made. -->

Headline:
Hook:
CTA:

-
-
-
