/**
 * Spoken prompts for riders (T-067, Pack 7.2 #14). Uses the phone's own speech engine; no
 * network, no dependency. Off by default; the rider turns it on with the speaker button.
 * If the phone has no Urdu voice, the browser's default voice reads the text.
 */
const KEY = "rx-voice";

export function voiceOn(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function setVoice(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? "1" : "0");
  } catch {
    /* storage off: voice stays off */
  }
}

/** Picks the best voice for the language: exact, then same language, else none (browser default). */
export function pickVoice<V extends { readonly lang: string }>(
  voices: readonly V[],
  lang: "en" | "ur",
): V | null {
  const want = lang === "ur" ? "ur" : "en";
  return (
    voices.find((v) => v.lang.toLowerCase() === `${want}-pk`) ??
    voices.find((v) => v.lang.toLowerCase().startsWith(want)) ??
    null
  );
}

export function speak(text: string, lang: "en" | "ur"): void {
  if (!voiceOn() || typeof window === "undefined" || !("speechSynthesis" in window)) return;
  const s = window.speechSynthesis;
  const u = new SpeechSynthesisUtterance(text.replace(/[✓✗📷📍💰🔊🔇]/gu, ""));
  u.lang = lang === "ur" ? "ur-PK" : "en-PK";
  const v = pickVoice(s.getVoices(), lang);
  if (v) u.voice = v;
  u.rate = 0.95;
  s.cancel();
  s.speak(u);
}
