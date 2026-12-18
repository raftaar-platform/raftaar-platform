/**
 * Network admin rules (T-144, TRD 3.11): cities, nodes, corridors, operators.
 * Mirrors the checks in the save_* RPCs; the database is the final guard.
 */
export const NODE_TYPES = [
  "outlet",
  "franchise_outlet",
  "city_hub",
  "gateway",
  "warehouse",
] as const;
export type NodeType = (typeof NODE_TYPES)[number];

/** Node code: CITY-KIND-NN, e.g. ISB-OUT-03. */
export const NODE_CODE = /^[A-Z]{2,4}-[A-Z]{2,4}-[0-9]{2}$/;

export type NodeProblem =
  | "code"
  | "name"
  | "type"
  | "parent_required"
  | "parent_type"
  | "parent_city"
  | "phone"
  | "location";

export interface NodeDraft {
  readonly code: string;
  readonly type: string;
  readonly name: string;
  readonly cityId: string;
  readonly parent: { readonly type: string; readonly cityId: string } | null;
  readonly phone: string | null;
  readonly lat: number | null;
  readonly lng: number | null;
}

/** Outlets hang under a hub or gateway in the same city; hubs and gateways stand alone. */
export function nodeProblem(n: NodeDraft): NodeProblem | null {
  if (!NODE_CODE.test(n.code)) return "code";
  const name = n.name.trim();
  if (name.length < 3 || name.length > 80) return "name";
  if (!(NODE_TYPES as readonly string[]).includes(n.type)) return "type";
  const isOutlet = n.type === "outlet" || n.type === "franchise_outlet";
  if (isOutlet && !n.parent) return "parent_required";
  if (n.parent) {
    if (n.parent.type !== "city_hub" && n.parent.type !== "gateway") return "parent_type";
    if (n.parent.cityId !== n.cityId) return "parent_city";
  }
  if (n.phone !== null && !/^\+[1-9][0-9]{7,14}$/.test(n.phone)) return "phone";
  if ((n.lat === null) !== (n.lng === null)) return "location";
  if (n.lat !== null && (n.lat < -90 || n.lat > 90 || (n.lng ?? 0) < -180 || (n.lng ?? 0) > 180))
    return "location";
  return null;
}

export type CorridorProblem = "same_node" | "endpoint_type" | "hours";

/** Linehaul runs between hubs or gateways, with a positive planned transit time (at most 72 h). */
export function corridorProblem(c: {
  readonly originType: string;
  readonly destinationType: string;
  readonly sameNode: boolean;
  readonly hours: number;
}): CorridorProblem | null {
  if (c.sameNode) return "same_node";
  const ok = (t: string) => t === "city_hub" || t === "gateway";
  if (!ok(c.originType) || !ok(c.destinationType)) return "endpoint_type";
  if (!(c.hours > 0 && c.hours <= 72)) return "hours";
  return null;
}
