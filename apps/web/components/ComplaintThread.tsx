import type { ReactNode } from "react";
import { type Complaint, isOpen } from "../lib/public/complaints";

/** One complaint with its messages; shared by the seller and admin pages (T-110). */
export function ComplaintThread({
  c,
  showSeller = true,
  labels,
  when,
  children,
}: {
  readonly c: Complaint;
  /** The seller's own page hides their shop name. */
  readonly showSeller?: boolean;
  readonly labels: {
    readonly category: string;
    readonly status: string;
    readonly you: string;
    readonly team: string;
    readonly decision: string;
    readonly outcome?: string;
  };
  readonly when: (iso: string) => string;
  /** Forms shown under the thread (add message, admin actions). */
  readonly children?: ReactNode;
}) {
  return (
    <article className="rx-card rx-complaint">
      <header className="rx-complaint__head">
        <strong className="rx-ltr" dir="ltr">
          {c.ref}
        </strong>
        <span className="rx-ltr" dir="ltr">
          {c.awb}
        </span>
        <span>{labels.category}</span>
        <span
          className={`rx-chip rx-chip--${isOpen(c.status) ? "warning" : c.status === "RESOLVED" ? "success" : "neutral"}`}
        >
          {labels.status}
        </span>
        {showSeller && c.seller ? <span className="rx-complaint__seller">{c.seller}</span> : null}
      </header>
      <ol className="rx-complaint__thread">
        <li className="is-mine">
          <span className="rx-complaint__who">
            {showSeller && c.seller ? c.seller : labels.you} · {when(c.createdAt)}
          </span>
          <p dir="auto">{c.description}</p>
        </li>
        {c.notes.map((n) => (
          <li key={n.id} className={n.mine ? "is-mine" : "is-team"}>
            <span className="rx-complaint__who">
              {n.mine ? labels.you : labels.team} · {when(n.at)}
            </span>
            <p dir="auto">{n.note}</p>
          </li>
        ))}
        {c.resolution ? (
          <li className="is-decision">
            <span className="rx-complaint__who">
              {labels.decision}
              {labels.outcome ? ` · ${labels.outcome}` : ""}
            </span>
            <p dir="auto">{c.resolution}</p>
          </li>
        ) : null}
      </ol>
      {children}
    </article>
  );
}
