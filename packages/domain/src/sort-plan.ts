/**
 * Hub sort and rider assignment (T-135, FL-14). Pure.
 * - Zones: each hub keeps delivery areas with keywords ("F-7", "Blue Area"). A parcel goes to the
 *   first zone whose keyword appears in the receiver address (spaces, dashes and case ignored).
 * - Rider room: how much more COD cash and how many more parcels a rider may take now. The
 *   database checks the same limits again when parcels are handed over (ADR 0007, ADR 0019).
 * - Plan: take parcels in order while they fit the room; the rest wait for another rider.
 */

export interface ZoneRule {
  readonly id: string;
  readonly keywords: readonly string[];
}

const squash = (s: string) => s.toLowerCase().replace(/[\s\-_.,/\\()]+/g, "");

export function zoneFor(address: string, zones: readonly ZoneRule[]): string | null {
  const a = squash(address);
  if (!a) return null;
  for (const z of zones) {
    for (const k of z.keywords) {
      const kw = squash(k);
      if (kw.length >= 2 && a.includes(kw)) return z.id;
    }
  }
  return null;
}

export interface RiderRoom {
  /** Rider may not take parcels at all (cash locked or overdue). */
  readonly blocked: boolean;
  /** More COD the rider may carry, in minor units; null = no cap (employee). */
  readonly cashRoomMinor: number | null;
  /** More parcels the rider may carry; null = no cap. */
  readonly parcelRoom: number | null;
}

export function riderRoom(input: {
  readonly cashStatus: string | null;
  readonly limitMinor: number | null;
  readonly exposureMinor: number;
  readonly parcelCap: number | null;
  readonly parcelsOut: number;
}): RiderRoom {
  const blocked = input.cashStatus === "LOCKED" || input.cashStatus === "OVERDUE";
  return {
    blocked,
    cashRoomMinor:
      input.limitMinor === null ? null : Math.max(0, input.limitMinor - input.exposureMinor),
    parcelRoom: input.parcelCap === null ? null : Math.max(0, input.parcelCap - input.parcelsOut),
  };
}

export interface PlanParcel {
  readonly awb: string;
  readonly codMinor: number;
}

export interface RunPlan {
  readonly take: readonly string[];
  readonly leave: readonly string[];
  readonly codMinor: number;
}

/** Fill a rider's run in the given order without going over their room; max 100 per run. */
export function planRun(parcels: readonly PlanParcel[], room: RiderRoom, maxRun = 100): RunPlan {
  if (room.blocked) return { take: [], leave: parcels.map((p) => p.awb), codMinor: 0 };
  const take: string[] = [];
  const leave: string[] = [];
  let cash = 0;
  for (const p of parcels) {
    const cod = Math.max(0, p.codMinor);
    const fitsCash = room.cashRoomMinor === null || cash + cod <= room.cashRoomMinor;
    const fitsCount =
      (room.parcelRoom === null || take.length < room.parcelRoom) && take.length < maxRun;
    if (fitsCash && fitsCount) {
      take.push(p.awb);
      cash += cod;
    } else leave.push(p.awb);
  }
  return { take, leave, codMinor: cash };
}
