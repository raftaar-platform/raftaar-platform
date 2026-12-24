import { TEMPLATE_CSV } from "../../../../../lib/booking/bulk-booking";

/** The CSV template for bulk booking, with obviously fake sample rows. */
export function GET(): Response {
  return new Response(TEMPLATE_CSV, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="raftaar-bulk-booking-template.csv"',
      "Cache-Control": "public, max-age=3600",
    },
  });
}
