/**
 * Barcodes for shipping labels (T-058). Pure.
 * - Code 128 (ISO/IEC 15417) for hub scanners: set B for letters, set C for the digit tail.
 * - QR (ISO/IEC 18004, via qrcode-generator) for phone cameras: opens the tracking page.
 */
import qrcode from "qrcode-generator";

/** Bar/space widths for symbol values 0..106 (106 = stop, which has 7 elements). */
const PATTERNS = (
  "212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 " +
  "221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 " +
  "221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 " +
  "212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 " +
  "231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 " +
  "231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 " +
  "314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 " +
  "112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 " +
  "111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 " +
  "214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 " +
  "114131 311141 411131 211412 211214 211232 2331112"
).split(" ");

const START_B = 104;
const START_C = 105;
const CODE_C = 99;
const STOP = 106;

/** Symbol values (start, data, checksum, stop) for printable ASCII text. */
export function code128Values(text: string): number[] {
  if (!/^[\x20-\x7e]{1,80}$/.test(text)) throw new Error("Code 128: printable ASCII only");
  const tail = /\d*$/.exec(text)?.[0] ?? "";
  const digits = tail.length >= 4 ? tail.slice(tail.length % 2) : "";
  const head = text.slice(0, text.length - digits.length);
  const values: number[] = [];
  if (head) {
    values.push(START_B, ...Array.from(head, (c) => c.charCodeAt(0) - 32));
    if (digits) values.push(CODE_C);
  } else values.push(START_C);
  for (let i = 0; i < digits.length; i += 2) values.push(Number(digits.slice(i, i + 2)));
  const check = values.reduce((sum, v, i) => sum + v * Math.max(i, 1), 0) % 103;
  return [...values, check, STOP];
}

/** Alternating bar/space widths in modules, starting with a bar. */
export function code128Widths(text: string): number[] {
  return code128Values(text).flatMap((v) => Array.from(PATTERNS[v] ?? "", Number));
}

/** SVG path drawing the bars, one unit per module, height 1 (scale it in the <svg>). */
export function code128Path(text: string): { readonly d: string; readonly modules: number } {
  let x = 10; // quiet zone of 10 modules on each side
  const parts: string[] = [];
  code128Widths(text).forEach((w, i) => {
    if (i % 2 === 0) parts.push(`M${x} 0h${w}v1h-${w}z`);
    x += w;
  });
  return { d: parts.join(""), modules: x + 10 };
}

/** QR modules as an SVG path, one unit per module including a 4-module quiet zone. */
export function qrPath(text: string): { readonly d: string; readonly size: number } {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  const parts: string[] = [];
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++) if (qr.isDark(r, c)) parts.push(`M${c + 4} ${r + 4}h1v1h-1z`);
  return { d: parts.join(""), size: n + 8 };
}
