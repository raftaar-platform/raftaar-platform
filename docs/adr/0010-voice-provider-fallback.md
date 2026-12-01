# ADR 0010: Two or more voice providers with automatic fallback

- Status: Accepted (founder decision, 30 Nov 2026: "set up two systems, so if one is not
  available we use the other")
- Extends: ADR 0004 (Urdu voiceover via Azure AI Speech)
- Context: Azure sign-up failed for the founder with "Signup can not be completed at this
  time". A single provider is a single point of failure for every video.

## Decision

- Narration is produced by the first provider that works, in this order (changeable with
  the `TTS_ORDER` setting):
  1. **Azure AI Speech**, voice `ur-PK-AsadNeural`. Native Pakistani Urdu.
  2. **Google Gemini speech** (Google AI Studio key). Free tier, many languages, Urdu
     included. Returns raw audio which we wrap as WAV.
  3. **ElevenLabs**, model `eleven_v3`, with a voice the founder picks in ElevenLabs.
- A provider without its key is skipped. Any one key is enough to get narration.
- If keys exist but every provider fails, the job fails (no silent video is posted). The
  log names only the provider and HTTP status; keys and responses are never printed.
- Keys live only in GitHub secrets: `AZURE_SPEECH_KEY`, `AZURE_SPEECH_REGION`,
  `GEMINI_API_KEY`, `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID` (or `ELEVENLABS_VOICE`).
- Code: providers in `tools/progress-video/src/tts.ts` (pure request and response
  handling, unit tested with a fake `fetch`); the network call in `scripts/voiceover.ts`.

## Timing (T-104)

Each scene gets its own line: hook, headline, every highlight, then the call to action. The
renderer measures each clip and makes that scene last as long as its line plus a short pause,
so the words on screen always match what is being said. Proven with test tones: each clip
plays only inside its own scene. A PR's own single `Voiceover:` line still works as before.

## Alternatives considered

- Azure only (ADR 0004): blocked today by the sign-up error.
- Open-source local models: no Urdu voice with a licence that allows commercial use.

## Consequences

- Narration keeps working when one vendor is down, out of quota or blocks an account.
- Voices differ slightly between providers; the video records which one was used in the
  job log.
