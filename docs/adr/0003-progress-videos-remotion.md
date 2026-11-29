# ADR 0003 — Build-in-public videos with Remotion

- Status: Accepted
- Date: 2026-11-29
- Deciders: Founders, lead developer

## Decision

Short progress videos are rendered in CI with Remotion (React + TypeScript), so the video
template lives in our repo in the same language as the rest of the platform.

- Copy comes only from a PR's "## Public update" section, then passes a sanitiser that
  drops anything mentioning code, schema, keys or security. No section, no video.
- Videos are stored as CI artifacts first; posting goes through Make.com with a founder's
  approval, never automatically.

## Licence note

Remotion is source-available, not open source. It is free for individuals and companies
of up to 3 people; above that a paid company licence is required. When the team grows
past 3, either buy the licence or move the template to plain ffmpeg (already on the
runners). The template is small, so switching is about a day of work.
