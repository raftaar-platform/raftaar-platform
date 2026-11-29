# ADR 0004: Urdu voiceover for progress videos via Azure AI Speech

- Status: Accepted (founder decision, 29 Nov 2026)
- Context: Build-in-public videos (ADR 0003) had music and on-screen text only. The
  founder asked for a narrator who explains what we are building, plus a stronger hook
  and call to action. Our audience is mainly Pakistani sellers, riders and buyers.

## Decision

- Narration is in Urdu, written by hand in each PR's `Voiceover:` line (Urdu script,
  max 240 characters). On-screen text stays English.
- Speech comes from Azure AI Speech, voice `ur-PK-AsadNeural` (alternative
  `ur-PK-UzmaNeural`), free F0 tier (about 500,000 characters a month; we use roughly
  250 per video).
- The key lives only in GitHub secrets `AZURE_SPEECH_KEY` and `AZURE_SPEECH_REGION`.
  It is never committed, logged or shared in chat. Without it, videos render with music.
- The video starts with a 2-second hook on screen from the first frame, shows platform
  progress, and ends with one call to action plus a follow button.

## Alternatives considered

- ElevenLabs: very natural, but weaker Urdu and a small free tier.
- Google Cloud TTS: Urdu voices are Indian Urdu (ur-IN), not Pakistani.
- Meta MMS open model: offline, but its licence (CC-BY-NC) forbids commercial use.

## Consequences

- One external dependency for audio. If Azure is unavailable, the video still renders
  without narration only when the key is absent; a configured key that fails stops the
  job so a silent video is never posted by mistake.
- Narration text passes the same safety filter as all public copy.
