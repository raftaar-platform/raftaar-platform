/**
 * Hub app shell (T-130): which mode and workflows a node gets, chosen by its node type. Pure.
 * station = city hub (receive, dispatch to riders, rider cash); gateway = intercity hub at the bus
 * terminal (receive, crate and seal, bus manifest); outlets use the counter app instead.
 */
export type HubMode = "station" | "gateway" | "counter" | "warehouse";

export type Workflow =
  | "receive"
  | "dispatch"
  | "cash"
  | "crate"
  | "manifest"
  | "incidents"
  | "zones"
  | "returns"
  | "count"
  | "collect"
  | "counter";

export interface WorkflowInfo {
  readonly id: Workflow;
  /** False while the screen is still being built (shown as "coming next"). */
  readonly ready: boolean;
  /** Task that builds it, for the "coming next" note. */
  readonly task?: string;
}

export function hubMode(nodeType: string | null | undefined): HubMode {
  switch (nodeType) {
    case "gateway":
      return "gateway";
    case "outlet":
    case "franchise_outlet":
      return "counter";
    case "warehouse":
      return "warehouse";
    default:
      return "station";
  }
}

const WORKFLOWS: Record<HubMode, readonly WorkflowInfo[]> = {
  station: [
    { id: "receive", ready: true },
    { id: "dispatch", ready: true },
    { id: "cash", ready: true },
    { id: "zones", ready: true },
    { id: "returns", ready: true },
    { id: "count", ready: true },
    { id: "collect", ready: true },
    { id: "crate", ready: true },
    { id: "manifest", ready: true },
    { id: "incidents", ready: true },
  ],
  gateway: [
    { id: "receive", ready: true },
    { id: "crate", ready: true },
    { id: "manifest", ready: true },
    { id: "count", ready: true },
    { id: "incidents", ready: true },
  ],
  counter: [
    { id: "counter", ready: true },
    { id: "collect", ready: true },
  ],
  warehouse: [{ id: "receive", ready: true }],
};

export function workflowsFor(mode: HubMode): readonly WorkflowInfo[] {
  return WORKFLOWS[mode];
}

/** True when the hub desk (receive/dispatch board) belongs on this mode's screen. */
export function showsDesk(mode: HubMode): boolean {
  return mode === "station" || mode === "gateway" || mode === "warehouse";
}
