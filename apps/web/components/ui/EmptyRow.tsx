/**
 * T-042: the one row a table shows when it has nothing to list, so an empty table reads as
 * "nothing yet" and not as "the page broke".
 */
export const EMPTY_TEXT = "Nothing here yet · ابھی کچھ نہیں";

export function EmptyRow({
  cols,
  text = EMPTY_TEXT,
}: {
  readonly cols: number;
  readonly text?: string;
}) {
  return (
    <tr>
      <td colSpan={cols} className="rx-empty">
        {text}
      </td>
    </tr>
  );
}
