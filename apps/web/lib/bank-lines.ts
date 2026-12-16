/** Bank and Raast statement lines pasted by finance (T-139, FL-19). Pure helpers. */
export interface BankLine {
  readonly channel: "BANK" | "RAAST";
  readonly value_date: string;
  readonly amount_minor: number;
  readonly reference: string;
}

export interface ParsedLines {
  readonly lines: BankLine[];
  readonly bad: number[];
}

const pad = (n: number) => String(n).padStart(2, "0");

/** YYYY-MM-DD or DD/MM/YYYY (also with - or .). Returns ISO date or null. */
export function parseDate(v: string): string | null {
  const s = v.trim();
  let y: number, m: number, d: number;
  let r = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (r) [y, m, d] = [Number(r[1]), Number(r[2]), Number(r[3])];
  else {
    r = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s);
    if (!r) return null;
    [d, m, y] = [Number(r[1]), Number(r[2]), Number(r[3])];
  }
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** "50,000.00" or "Rs 50000" (rupees) to paisa; positive only. */
export function parseAmount(v: string): number | null {
  const s = v.replace(/rs\.?|pkr|,|\s/gi, "");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const minor = Math.round(Number(s) * 100);
  return minor > 0 && Number.isSafeInteger(minor) ? minor : null;
}

/**
 * One line per row: date, amount, reference, optional channel (BANK or RAAST).
 * Rows pasted from Excel use tabs; otherwise commas (then the amount must not contain commas).
 * A first row that is a heading is ignored; other rows that do not read are reported by number.
 */
export function parseBankLines(text: string): ParsedLines {
  const lines: BankLine[] = [];
  const bad: number[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    if (raw.trim() === "") return;
    const cells = (raw.includes("\t") ? raw.split("\t") : raw.split(",")).map((c) =>
      c.trim().replace(/^"|"$/g, ""),
    );
    const date = parseDate(cells[0] ?? "");
    const amount = parseAmount(cells[1] ?? "");
    const reference = (cells[2] ?? "").slice(0, 140);
    const ch = (cells[3] ?? "").toUpperCase();
    const channel = ch === "RAAST" || /raast/i.test(reference) ? "RAAST" : "BANK";
    if (
      !date ||
      amount === null ||
      reference === "" ||
      (ch !== "" && ch !== "BANK" && ch !== "RAAST")
    ) {
      if (!(i === 0 && !date)) bad.push(i + 1);
      return;
    }
    lines.push({ channel, value_date: date, amount_minor: amount, reference });
  });
  return { lines, bad };
}

export type MatchResult =
  | "ok"
  | "note"
  | "no_line"
  | "line_matched"
  | "no_deposit"
  | "deposit_matched"
  | "amount"
  | "failed";
const RESULTS: readonly MatchResult[] = [
  "ok",
  "note",
  "no_line",
  "line_matched",
  "no_deposit",
  "deposit_matched",
  "amount",
];
export const parseMatch = (v: unknown): MatchResult =>
  RESULTS.includes(v as MatchResult) ? (v as MatchResult) : "failed";

export const MATCH_TEXT: Record<MatchResult, string> = {
  ok: "Matched",
  note: "Write a note of at least 5 letters",
  no_line: "Bank line not found",
  line_matched: "This bank line is already matched",
  no_deposit: "Deposit not found",
  deposit_matched: "This deposit is already matched",
  amount: "Amounts do not agree",
  failed: "Could not save. Try again.",
};
