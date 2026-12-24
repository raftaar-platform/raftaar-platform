"use server";

import { revalidatePath } from "next/cache";
import { type MatchResult, parseBankLines, parseMatch } from "../../../lib/admin/bank-lines";
import { supabaseServer } from "../../../lib/supabase/server";
import { UUID } from "../../../lib/shared/format";

export interface ImportState {
  readonly result: { added: number; skipped: number; autoMatched: number } | null;
  readonly bad: number[];
  readonly error: "empty" | "not_finance" | "bad_line" | "failed" | null;
}

/** Finance pastes bank or Raast statement rows; the database skips repeats and auto-matches. */
export async function importLines(_prev: ImportState, form: FormData): Promise<ImportState> {
  const parsed = parseBankLines(String(form.get("rows") ?? "").slice(0, 400_000));
  if (parsed.bad.length > 0) return { result: null, bad: parsed.bad, error: "bad_line" };
  if (parsed.lines.length === 0) return { result: null, bad: [], error: "empty" };
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("import_bank_lines", { p_lines: parsed.lines });
  if (error) {
    const m = error.message;
    return {
      result: null,
      bad: [],
      error: m.includes("FINANCE_ONLY")
        ? "not_finance"
        : m.includes("BAD_LINE")
          ? "bad_line"
          : "failed",
    };
  }
  const r = data as { added?: number; skipped?: number; auto_matched?: number } | null;
  revalidatePath("/admin/bank");
  return {
    result: { added: r?.added ?? 0, skipped: r?.skipped ?? 0, autoMatched: r?.auto_matched ?? 0 },
    bad: [],
    error: null,
  };
}

export async function matchLine(form: FormData): Promise<MatchResult> {
  const line = String(form.get("line") ?? "");
  const deposit = String(form.get("deposit") ?? "");
  const note = String(form.get("note") ?? "")
    .trim()
    .slice(0, 300);
  if (!UUID.test(line) || !UUID.test(deposit)) return "failed";
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("match_bank_line", {
    p_line: line,
    p_deposit: deposit,
    p_note: note,
  });
  if (error) return "failed";
  const r = parseMatch(data);
  if (r === "ok") revalidatePath("/admin/bank");
  return r;
}
