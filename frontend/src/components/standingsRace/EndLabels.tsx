import { DIM_COLOR, type Team } from './raceLabels'
import { usePlotArea, useYAxisScale } from 'recharts'

/** Team names at the right end of the lines, spread so they do not overlap. */

const LABEL_GAP = 13

// End-of-line team labels, rendered as a single coordinated layer so they can be
// spread vertically to avoid overlapping. Reads the live y-scale/plot area from the
// chart, so it stays correct when the Brush zooms into a sub-range.
export function EndLabels({
  row,
  teams,
  colorForTeam,
  isOn,
  hasHighlight,
  labelFor,
  valueText,
  gap = 6,
}: {
  row: Record<string, number | string> | undefined
  teams: Team[]
  colorForTeam: (idx: number) => string
  isOn: (teamId: number) => boolean
  hasHighlight: boolean
  labelFor: (teamName: string) => string
  valueText?: (value: number) => string
  /** Space before the labels; wider while tonight's hollow point sits at the edge. */
  gap?: number
}) {
  const plot = usePlotArea()
  const yScale = useYAxisScale()
  if (!plot || !yScale || !row) return null

  const labels: { name: string; value?: string; y: number; color: string }[] = []
  teams.forEach((team, idx) => {
    const on = isOn(team.team_id)
    // When a team is spotlighted, only label the highlighted lines to cut clutter.
    if (hasHighlight && !on) return
    const value = Number(row[team.team_name])
    if (Number.isNaN(value)) return
    const yPix = yScale(value)
    if (yPix == null || Number.isNaN(yPix)) return
    labels.push({
      name: labelFor(team.team_name),
      value: valueText?.(value),
      y: yPix as number,
      color: on ? colorForTeam(idx) : DIM_COLOR,
    })
  })
  if (labels.length === 0) return null

  // Spread labels so they never overlap: push each one below the previous when too close,
  // then shift the whole stack back inside the plot area if it overflowed.
  labels.sort((a, b) => a.y - b.y)
  for (let i = 1; i < labels.length; i++) {
    if (labels[i].y < labels[i - 1].y + LABEL_GAP) labels[i].y = labels[i - 1].y + LABEL_GAP
  }
  const top = plot.y
  const bottom = plot.y + plot.height
  const overflow = labels[labels.length - 1].y - bottom
  if (overflow > 0) for (const l of labels) l.y -= overflow
  if (labels[0].y < top) {
    const shift = top - labels[0].y
    for (const l of labels) l.y += shift
    for (let i = 1; i < labels.length; i++) {
      if (labels[i].y < labels[i - 1].y + LABEL_GAP) labels[i].y = labels[i - 1].y + LABEL_GAP
    }
  }

  const x = plot.x + plot.width + gap
  return (
    <g>
      {labels.map((l, i) => (
        <text key={i} x={x} y={l.y} fontSize={11} fontWeight={600} fill={l.color} dominantBaseline="middle">
          {l.name}
          {l.value !== undefined && (
            <tspan fontWeight={400} className="fill-ink-3">{` ${l.value}`}</tspan>
          )}
        </text>
      ))}
    </g>
  )
}
