"use client";

/** Opens the browser print dialog (choose the 4×6 or A6 paper there). */
export function PrintButton({ children }: { readonly children: React.ReactNode }) {
  return (
    <button type="button" className="rx-btn rx-btn--primary" onClick={() => window.print()}>
      {children}
    </button>
  );
}
