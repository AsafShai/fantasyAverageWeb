/** The space of the rows a long table has not drawn (`useRowWindow`). */
export function RowGap({ height, colSpan }: { height: number; colSpan: number }) {
  return (
    <tr aria-hidden="true" data-gap="true" style={{ overflowAnchor: 'none' }}>
      <td colSpan={colSpan} style={{ height, padding: 0, border: 0, background: 'none', position: 'static' }} />
    </tr>
  )
}
