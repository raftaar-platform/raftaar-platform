/** Isometric projection helpers for the home story scene. Pure, no I/O. */

export const ISO_COS = Math.cos(Math.PI / 6);
export const ISO_SIN = 0.5;

/** Ground point (x, y) at height z to screen coordinates. */
export function iso(x: number, y: number, z = 0): readonly [number, number] {
  return [round((x - y) * ISO_COS), round((x + y) * ISO_SIN - z)];
}

function round(n: number): number {
  return Math.round(n * 10) / 10;
}

function pts(list: ReadonlyArray<readonly [number, number]>): string {
  return list.map(([a, b]) => `${a},${b}`).join(" ");
}

export interface IsoBox {
  readonly top: string;
  readonly left: string;
  readonly right: string;
}

/** A box standing on the ground at (x, y), w along x, d along y, h tall. */
export function isoBox(x: number, y: number, w: number, d: number, h: number): IsoBox {
  return {
    top: pts([iso(x, y, h), iso(x + w, y, h), iso(x + w, y + d, h), iso(x, y + d, h)]),
    left: pts([iso(x, y + d, h), iso(x + w, y + d, h), iso(x + w, y + d, 0), iso(x, y + d, 0)]),
    right: pts([iso(x + w, y, h), iso(x + w, y + d, h), iso(x + w, y + d, 0), iso(x + w, y, 0)]),
  };
}

/** A flat tile on the ground. */
export function isoTile(x: number, y: number, w: number, d: number): string {
  return pts([iso(x, y), iso(x + w, y), iso(x + w, y + d), iso(x, y + d)]);
}

/** Next scene index, wrapping round. */
export function nextScene(current: number, count: number): number {
  if (count <= 0) return 0;
  return (current + 1) % count;
}
