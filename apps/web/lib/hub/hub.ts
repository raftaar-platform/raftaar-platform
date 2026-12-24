/** Hub receive and dispatch (T-111). Pure helpers, tested. */
import { isValidAwb } from "@raftaar/domain";

/** Text from a scanner or typed list → unique valid AWBs, in order. Scanners send one code per line. */
export function scannedAwbs(text: string): {
  readonly valid: string[];
  readonly invalid: string[];
} {
  const seen = new Set<string>();
  const valid: string[] = [];
  const invalid: string[] = [];
  for (const raw of text.split(/[\s,;]+/)) {
    const a = raw.trim().toUpperCase();
    if (!a || seen.has(a)) continue;
    seen.add(a);
    (isValidAwb(a) ? valid : invalid).push(a);
  }
  return { valid, invalid };
}

export interface ScanResult {
  readonly awb: string;
  readonly ok: boolean;
  readonly to?: string;
  readonly local?: boolean;
  readonly attempt?: number;
  readonly error?: string;
}

export function parseScanResults(v: unknown): ScanResult[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((r: Record<string, unknown>) =>
    typeof r.awb === "string"
      ? [
          {
            awb: r.awb,
            ok: r.ok === true,
            ...(typeof r.to === "string" ? { to: r.to } : {}),
            ...(typeof r.local === "boolean" ? { local: r.local } : {}),
            ...(Number.isInteger(r.attempt) ? { attempt: Number(r.attempt) } : {}),
            ...(typeof r.error === "string" ? { error: r.error } : {}),
          },
        ]
      : [],
  );
}

export interface HubBoard {
  readonly node: { readonly id: string; readonly code: string; readonly city: string } | null;
  readonly ready: readonly {
    readonly awb: string;
    readonly state: string;
    readonly attempts: number;
    readonly area: string;
    readonly codMinor: number;
    readonly retryOn: string | null;
  }[];
  /** ADR 0020: a code typed offline was wrong: call the buyer, then the rider finishes. */
  readonly needsCall: readonly { readonly awb: string; readonly rider: string }[];
  readonly outbound: number;
  readonly outForDelivery: number;
  readonly riders: readonly {
    readonly id: string;
    readonly name: string;
    readonly outNow: number;
  }[];
}

export function parseBoard(v: unknown): HubBoard {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const arr = (x: unknown) => (Array.isArray(x) ? (x as Record<string, unknown>[]) : []);
  const n = o.node as Record<string, unknown> | null;
  return {
    node:
      n && typeof n.id === "string"
        ? { id: n.id, code: String(n.code ?? ""), city: String(n.city ?? "") }
        : null,
    ready: arr(o.ready).map((r) => ({
      awb: String(r.awb ?? ""),
      state: String(r.state ?? ""),
      attempts: Number(r.attempts) || 0,
      area: String(r.area ?? ""),
      codMinor: Number(r.cod_minor) || 0,
      retryOn: typeof r.retry_on === "string" ? r.retry_on : null,
    })),
    needsCall: arr(o.needs_call).map((r) => ({
      awb: String(r.awb ?? ""),
      rider: String(r.rider ?? ""),
    })),
    outbound: Number(o.outbound) || 0,
    outForDelivery: Number(o.out_for_delivery) || 0,
    riders: arr(o.riders).map((r) => ({
      id: String(r.id ?? ""),
      name: String(r.name ?? ""),
      outNow: Number(r.out_now) || 0,
    })),
  };
}
