"use client";

import { useRef, type ReactNode } from "react";

/** Native <dialog>: focus is trapped and Escape closes it without extra code. */
export function Dialog({
  openLabel,
  title,
  children,
  closeLabel = "Close",
}: {
  readonly openLabel: string;
  readonly title: string;
  readonly children: ReactNode;
  readonly closeLabel?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        type="button"
        className="rx-btn rx-btn--secondary"
        onClick={() => ref.current?.showModal()}
      >
        {openLabel}
      </button>
      <dialog ref={ref} className="rx-dialog" aria-labelledby="rx-dialog-title">
        <h2 id="rx-dialog-title" className="rx-dialog__title">
          {title}
        </h2>
        <div className="rx-dialog__body">{children}</div>
        <form method="dialog" className="rx-dialog__actions">
          <button type="submit" className="rx-btn rx-btn--primary">
            {closeLabel}
          </button>
        </form>
      </dialog>
    </>
  );
}
