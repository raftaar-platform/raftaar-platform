import type { ParcelState } from "@raftaar/domain";
import { STATUS } from "../../lib/shared/status";

interface StatusChipProps {
  readonly state: ParcelState;
  readonly lang?: "en" | "ur";
}

export function StatusChip({ state, lang = "en" }: StatusChipProps) {
  const s = STATUS[state];
  return (
    <span
      className={`rx-chip rx-chip--${s.tone}`}
      lang={lang}
      dir={lang === "ur" ? "rtl" : undefined}
    >
      {lang === "ur" ? s.ur : s.en}
    </span>
  );
}
