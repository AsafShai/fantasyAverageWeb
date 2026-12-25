/**
 * The space of the rows a long table has not drawn (`useRowWindow`), ruled like rows `row` high, so that a
 * scroll that outruns the drawing shows an empty list and not a hole.
 */
export function RowGap({ height, row, colSpan }: { height: number; row: number; colSpan: number }) {
  const lines = row > 1 ? `repeating-linear-gradient(transparent 0 ${row - 1}px, var(--mr-divider) 0 ${row}px)` : 'none'
  return (
    <tr aria-hidden="true" data-gap="true" style={{ overflowAnchor: 'none' }}>
      <td colSpan={colSpan} style={{ height, padding: 0, border: 0, background: lines, position: 'static' }} />
    </tr>
  )
}
