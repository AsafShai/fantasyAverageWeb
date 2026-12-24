import { Checkbox } from '../../ui'

import '../../mobile/team/team.css'

/** Simple switch to color roster stat cells by league z-score heatmap. */
export default function HeatmapStatsSwitch({ on, onChange }: { on: boolean; onChange: (next: boolean) => void }) {
  return (
    <label className="mr-tm-heat-row">
      <span className="mr-tm-heat-label">Heatmap stats</span>
      <Checkbox
        role="switch"
        className="mr-tm-heat-switch"
        checked={on}
        onChange={(e) => onChange(e.target.checked)}
        aria-label="Color stat cells with heatmap"
      />
    </label>
  )
}