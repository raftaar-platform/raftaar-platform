"use client";

import { useState, useTransition } from "react";
import { issueLink, revokeLink } from "../../app/admin/load-board/actions";

export function LinkDesk({
  operator,
  name,
  hasLink,
  origin,
}: {
  readonly operator: string;
  readonly name: string;
  readonly hasLink: boolean;
  readonly origin: string;
}) {
  const [pending, start] = useTransition();
  const [url, setUrl] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const wa = url
    ? `https://wa.me/?text=${encodeURIComponent(`Raftaar load board for ${name}. Keep this link private: ${url}`)}`
    : null;

  return (
    <div>
      {err ? (
        <p className="rx-crates__msg is-bad" role="alert">
          {err}
        </p>
      ) : null}
      {url ? (
        <p className="rx-crates__msg is-ok" role="status">
          Shown once. Send it to the owner only: <span className="rx-ltr">{url}</span>{" "}
          {wa ? (
            <a href={wa} target="_blank" rel="noreferrer">
              Send on WhatsApp
            </a>
          ) : null}
        </p>
      ) : null}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button
          className="rx-btn rx-btn--primary"
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await issueLink(operator);
              if ("token" in r) {
                setErr(null);
                setUrl(`${origin}/b/${r.token}`);
              } else setErr(r.error);
            })
          }
        >
          {hasLink ? "Make a new link (old one stops)" : "Make board link"}
        </button>
        {hasLink ? (
          <button
            className="rx-btn"
            type="button"
            disabled={pending}
            onClick={() =>
              start(async () => {
                setUrl(null);
                setErr(await revokeLink(operator));
              })
            }
          >
            Close link
          </button>
        ) : null}
      </div>
    </div>
  );
}
