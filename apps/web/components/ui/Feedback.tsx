import type { ReactNode } from "react";

/** Inline message banner. "alert" interrupts screen readers; "status" waits politely. */
export function Banner({
  tone,
  children,
  action,
}: {
  readonly tone: "info" | "warning" | "success" | "danger";
  readonly children: ReactNode;
  readonly action?: ReactNode;
}) {
  return (
    <div className={`rx-banner rx-banner--${tone}`} role={tone === "danger" ? "alert" : "status"}>
      <div className="rx-banner__text">{children}</div>
      {action ? <div className="rx-banner__action">{action}</div> : null}
    </div>
  );
}

/** Small confirmation that appears after an action. */
export function Toast({ children }: { readonly children: ReactNode }) {
  return (
    <div className="rx-toast" role="status" aria-live="polite">
      {children}
    </div>
  );
}
