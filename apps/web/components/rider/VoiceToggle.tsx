"use client";

import { useEffect, useState } from "react";
import { setVoice, speak, voiceOn } from "../../lib/shared/voice";

const TEXT = {
  en: { on: "Voice on", off: "Voice off", hello: "Voice prompts are on." },
  ur: { on: "آواز آن", off: "آواز بند", hello: "آواز والی ہدایات آن ہو گئی ہیں۔" },
} as const;

/** Speaker button (T-067): turns spoken prompts on or off for this phone. */
export function VoiceToggle({ lang }: { readonly lang: "en" | "ur" }) {
  const t = TEXT[lang];
  const [on, setOn] = useState(false);
  useEffect(() => setOn(voiceOn()), []);
  return (
    <button
      type="button"
      className="rx-btn rx-btn--secondary rx-voice"
      aria-pressed={on}
      onClick={() => {
        setVoice(!on);
        setOn(!on);
        if (!on) speak(t.hello, lang);
      }}
    >
      {on ? "🔊" : "🔇"} {on ? t.on : t.off}
    </button>
  );
}
