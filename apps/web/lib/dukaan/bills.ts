/** Dukaan OS bills on the phone (T-571): queued bills shown at once, plain-text bills for WhatsApp. */
import { billTotals, pkWhatsAppNumber } from "@raftaar/domain";
import type { DukaanEvent, ShopBill } from "./dukaan-events";

/** Server bills plus bills still on the phone, newest first; queued returns count as returned. */
export function mergeBills(
  server: readonly ShopBill[],
  queued: readonly DukaanEvent[],
): ShopBill[] {
  const byId = new Map<string, ShopBill>(server.map((b) => [b.id, b]));
  const lineById = new Map(server.flatMap((b) => b.lines.map((l) => [l.id, l] as const)));
  const out: ShopBill[] = [];
  for (const e of queued) {
    if (e.event_type === "bill_created" && !byId.has(e.payload.bill_id)) {
      const p = e.payload;
      const tt = billTotals(
        p.lines.map((l) => ({
          qty: l.qty,
          unitPriceMinor: l.unit_price_minor,
          discountMinor: l.discount_minor,
        })),
        p.discount_minor,
      );
      const b: ShopBill = {
        id: p.bill_id,
        bill_no: p.bill_no,
        kind: "sale",
        original_bill_id: null,
        payment_mode: p.payment_mode,
        customer_name: p.customer_name,
        customer_phone: p.customer_phone,
        subtotal_minor: p.subtotal_minor,
        discount_minor: p.discount_minor,
        total_minor: p.total_minor,
        client_created_at: e.client_created_at,
        pending: true,
        lines: p.lines.map((l, i) => ({
          id: l.line_id,
          item_id: l.item_id,
          name: l.name,
          qty: l.qty,
          unit_price_minor: l.unit_price_minor,
          discount_minor: l.discount_minor,
          amount_minor: typeof tt === "string" ? 0 : (tt.lineAmounts[i] ?? 0),
          original_line_id: null,
          returned_qty: 0,
        })),
      };
      byId.set(b.id, b);
      for (const l of b.lines) lineById.set(l.id, l);
      out.push(b);
    } else if (e.event_type === "bill_returned" && !byId.has(e.payload.bill_id)) {
      const p = e.payload;
      const orig = byId.get(p.original_bill_id);
      const b: ShopBill = {
        id: p.bill_id,
        bill_no: p.bill_no,
        kind: "return",
        original_bill_id: p.original_bill_id,
        payment_mode: orig?.payment_mode ?? "cash",
        customer_name: orig?.customer_name ?? null,
        customer_phone: orig?.customer_phone ?? null,
        subtotal_minor: p.total_minor,
        discount_minor: 0,
        total_minor: p.total_minor,
        client_created_at: e.client_created_at,
        pending: true,
        lines: p.lines.map((l) => {
          const o = lineById.get(l.original_line_id);
          return {
            id: l.line_id,
            item_id: o?.item_id ?? "",
            name: o?.name ?? "",
            qty: l.qty,
            unit_price_minor: o?.unit_price_minor ?? 0,
            discount_minor: 0,
            amount_minor: l.amount_minor,
            original_line_id: l.original_line_id,
            returned_qty: 0,
          };
        }),
      };
      byId.set(b.id, b);
      out.push(b);
    }
  }
  // Queued returns also count as returned on the original lines.
  const queuedReturned = new Map<string, number>();
  for (const b of out)
    if (b.kind === "return")
      for (const l of b.lines)
        if (l.original_line_id)
          queuedReturned.set(
            l.original_line_id,
            (queuedReturned.get(l.original_line_id) ?? 0) + l.qty,
          );
  const withReturns = [...server, ...out].map((b) =>
    b.kind === "sale" && b.lines.some((l) => queuedReturned.has(l.id))
      ? {
          ...b,
          lines: b.lines.map((l) => ({
            ...l,
            returned_qty:
              Math.round((l.returned_qty + (queuedReturned.get(l.id) ?? 0)) * 1000) / 1000,
          })),
        }
      : b,
  );
  return withReturns.sort((a, b) => b.client_created_at.localeCompare(a.client_created_at));
}

/** Bill time in Pakistan time, "2026-12-24 15:00" (Western digits, as elsewhere in the app). */
export function billTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 16).replace("T", " ");
  const p = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(d);
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return `${g("year")}-${g("month")}-${g("day")} ${g("hour")}:${g("minute")}`;
}

export function rupees(minor: number): string {
  return `Rs ${(minor / 100).toLocaleString("en-PK", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

export function qtyText(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
}

const T = {
  ur: {
    sale: "بل",
    ret: "واپسی",
    of: "بل",
    date: "تاریخ",
    customer: "گاہک",
    subtotal: "کل",
    discount: "رعایت",
    total: "ادا کرنا ہے",
    refund: "واپس رقم",
    cash: "نقد",
    wallet: "موبائل والٹ",
    notFbr: "یہ FBR ٹیکس انوائس نہیں ہے۔",
    thanks: "شکریہ!",
  },
  en: {
    sale: "Bill",
    ret: "Return",
    of: "of bill",
    date: "Date",
    customer: "Customer",
    subtotal: "Subtotal",
    discount: "Discount",
    total: "Total",
    refund: "Refund",
    cash: "Cash",
    wallet: "Mobile wallet",
    notFbr: "This is not an FBR tax invoice.",
    thanks: "Thank you!",
  },
} as const;
export const BILL_TEXT = T;

/** The bill as plain text for a WhatsApp message (no prices hidden, no cost price). */
export function billPlainText(
  lang: "ur" | "en",
  shopName: string,
  bill: ShopBill,
  originalNo?: string,
): string {
  const t = T[lang];
  const when = billTime(bill.client_created_at);
  const head =
    bill.kind === "sale"
      ? `${t.sale} ${bill.bill_no}`
      : `${t.ret} ${bill.bill_no}${originalNo ? ` (${t.of} ${originalNo})` : ""}`;
  const lines = bill.lines.map(
    (l) =>
      `${l.name}: ${qtyText(l.qty)} × ${rupees(l.unit_price_minor)} = ${rupees(l.amount_minor)}${
        l.discount_minor ? ` (−${rupees(l.discount_minor)})` : ""
      }`,
  );
  const sums =
    bill.kind === "sale"
      ? [
          `${t.subtotal}: ${rupees(bill.subtotal_minor)}`,
          ...(bill.discount_minor ? [`${t.discount}: −${rupees(bill.discount_minor)}`] : []),
          `${t.total}: ${rupees(bill.total_minor)} (${bill.payment_mode === "wallet" ? t.wallet : t.cash})`,
        ]
      : [`${t.refund}: ${rupees(bill.total_minor)}`];
  return [
    `*${shopName}*`,
    head,
    `${t.date}: ${when}`,
    ...(bill.customer_name ? [`${t.customer}: ${bill.customer_name}`] : []),
    "",
    ...lines,
    "",
    ...sums,
    "",
    t.notFbr,
    t.thanks,
  ].join("\n");
}

/** wa.me link: straight to the customer when we have a Pakistani mobile, else pick a chat. */
export function billShareLink(text: string, phone: string | null): string {
  const n = phone ? pkWhatsAppNumber(phone) : null;
  return `https://wa.me/${n ?? ""}?text=${encodeURIComponent(text)}`;
}
