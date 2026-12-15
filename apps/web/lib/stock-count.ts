/** Blind stock count screen (T-137, FL-32): errors and EN/UR text. */
export type CountError = "not_staff" | "not_manager" | "closed" | "awb" | "note" | "failed";

export function countError(m: string | null | undefined): CountError {
  const s = m ?? "";
  if (s.includes("NOT_STAFF_AT_THIS_NODE")) return "not_staff";
  if (s.includes("NOT_HUB_MANAGER")) return "not_manager";
  if (s.includes("DAY_ALREADY_CLOSED")) return "closed";
  if (s.includes("BAD_AWB")) return "awb";
  if (s.includes("NOTE_REQUIRED")) return "note";
  return "failed";
}

export const COUNT_TEXT = {
  en: {
    title: "Daily stock count",
    back: "Back to hub",
    hint: "Scan every parcel on the shelves. You will not see the system figure until the day is closed.",
    start: "Start today's count",
    scan: "Scan or type tracking number",
    add: "Add",
    scanned: (n: number) => `${n} parcels scanned`,
    close: "Close the day",
    note: "Note (needed if anything is missing or extra)",
    closeHint: "Only the hub manager can close the day.",
    result: "Today's result",
    expected: "In system",
    counted: "Counted",
    missing: "Missing",
    extra: "Extra (not in system here)",
    allOk: "Count matches the system.",
    history: "Last closed days",
    errors: {
      not_staff: "You do not work at this hub",
      not_manager: "Only the hub manager can close the day.",
      closed: "Today is already closed.",
      awb: "That is not a tracking number",
      note: "Something is missing or extra: write a note first.",
      failed: "Could not save. Try again.",
    } as Record<CountError, string>,
  },
  ur: {
    title: "روزانہ اسٹاک گنتی",
    back: "ہب پر واپس",
    hint: "شیلف پر ہر پارسل اسکین کریں۔ دن بند ہونے تک سسٹم کی تعداد نظر نہیں آئے گی۔",
    start: "آج کی گنتی شروع کریں",
    scan: "ٹریکنگ نمبر اسکین یا لکھیں",
    add: "شامل کریں",
    scanned: (n: number) => `${n} پارسل اسکین ہوئے`,
    close: "دن بند کریں",
    note: "نوٹ (اگر کچھ کم یا زیادہ ہو تو لازمی)",
    closeHint: "صرف ہب مینیجر دن بند کر سکتا ہے۔",
    result: "آج کا نتیجہ",
    expected: "سسٹم میں",
    counted: "گنے گئے",
    missing: "غائب",
    extra: "زائد (یہاں سسٹم میں نہیں)",
    allOk: "گنتی سسٹم سے ملتی ہے۔",
    history: "پچھلے بند دن",
    errors: {
      not_staff: "آپ اس ہب پر کام نہیں کرتے",
      not_manager: "صرف ہب مینیجر دن بند کر سکتا ہے۔",
      closed: "آج کا دن پہلے ہی بند ہے۔",
      awb: "یہ ٹریکنگ نمبر نہیں",
      note: "کچھ کم یا زیادہ ہے: پہلے نوٹ لکھیں۔",
      failed: "محفوظ نہیں ہو سکا، دوبارہ کوشش کریں",
    } as Record<CountError, string>,
  },
} as const;
