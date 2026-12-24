import type { ReactNode } from "react";
import { EMPTY_TEXT, EmptyRow } from "./EmptyRow";

export interface Column<T> {
  readonly key: string;
  readonly label: string;
  readonly render: (row: T) => ReactNode;
  readonly align?: "start" | "end";
}

/** A table on wide screens; each row becomes a card on phones (labels come from data-label). */
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  caption,
  empty,
}: {
  readonly columns: readonly Column<T>[];
  readonly rows: readonly T[];
  readonly rowKey: (row: T) => string;
  readonly caption: string;
  /** Shown when there are no rows (T-042). */
  readonly empty?: string;
}) {
  return (
    <div className="rx-table-wrap">
      <table className="rx-table">
        <caption className="rx-sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" style={{ textAlign: c.align ?? "start" }}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? <EmptyRow cols={columns.length} text={empty ?? EMPTY_TEXT} /> : null}
          {rows.map((r) => (
            <tr key={rowKey(r)}>
              {columns.map((c) => (
                <td key={c.key} data-label={c.label} style={{ textAlign: c.align ?? "start" }}>
                  {c.render(r)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
