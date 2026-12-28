/** A heatmap cell: the value, and under it its roto points and moves in the cell's own text color (green and red would vanish on it). */
export const HeatValue = ({ value, note }: { value: string | number | undefined; note: string }) => (
  <span className="flex flex-col items-center justify-center whitespace-nowrap leading-tight">
    <span>{value}</span>
    <span className="min-h-3.5 text-2xs font-semibold">{note}</span>
  </span>
)
