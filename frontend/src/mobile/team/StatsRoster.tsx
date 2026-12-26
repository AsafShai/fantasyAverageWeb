import { useState } from 'react'
import type { TimePeriod } from '../../types/api'
import type { MobileTeamDetailProps } from './types'
import { useInjuryBadges } from '../../hooks/useInjuryBadges'
import { rosterStatHeatEligible, rosterStatHeatStyle, type RosterStatColumnKey } from '../../utils/teamRosterStatMeta'
import HeatmapStatsSwitch from '../../components/team/HeatmapStatsSwitch'
import { Segmented, PhoneButton, ChipRow, Chip, PhoneCard, PhoneTable, Checkbox } from '../../ui'
import DateRangePicker, { CoverageNotice } from '../../components/DateRangePicker'
import { Th, NameCell, StatusCell } from './rosterCells'
import { slotOf } from './slotOf'
import { injuryBadgeFor } from '../../utils/injuryBadges'
import { FollowsWeights } from '../../components/WeightsStripe'
import { useFollowedWeights } from '../../hooks/useCategoryWeights'

// ── Stats ──────────────────────────────────────────────────────────────────

const PERIODS: { value: TimePeriod; label: string }[] = [
  { value: 'season', label: '📅 Full Season' },
  { value: 'last_7', label: '🔥 Last 7 Days' },
  { value: 'last_15', label: '📊 Last 15 Days' },
  { value: 'last_30', label: '📈 Last 30 Days' },
]

const fmtRange = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

export function StatsRoster(p: MobileTeamDetailProps) {
  const [customOpen, setCustomOpen] = useState(false)
  const injuryBadges = useInjuryBadges(p.coverageDate)
  const weighted = !!useFollowedWeights()
  const isPct = (k: string) => k === 'fg_percentage' || k === 'ft_percentage'
  const avg = p.teamAverage
  const sortProps = { sortBy: p.sortBy, sortOrder: p.sortOrder, onSort: p.onSort }
  const cellStyle = (playerId: number | null | undefined, statKey: RosterStatColumnKey) => {
    if (!p.statHeatmap || !rosterStatHeatEligible(statKey) || playerId == null) return undefined
    const z = p.rosterStatMeta.zByPlayerId.get(playerId)?.[statKey]
    return rosterStatHeatStyle(z, p.isDarkTheme)
  }
  const formatStatCell = (pl: (typeof p.players)[number], key: string) => {
    if (key === 'rank') {
      return pl.player_id != null ? p.rosterStatMeta.rankByPlayerId.get(pl.player_id) ?? '—' : '—'
    }
    if (key === 'usg_pct') return p.formatUsg(pl)
    if (key === 'gp') return pl.stats.gp
    return p.formatStat(pl.stats[key as keyof typeof pl.stats] as number, pl.stats.gp, isPct(key))
  }

  return (
    <>
      <div className="mr-row">
        <HeatmapStatsSwitch on={p.statHeatmap} onChange={p.onStatHeatmap} />
        <Segmented
          label="Values"
          size="sm"
          className="min-w-max!"
          options={[
            { value: 'avg', label: 'Per Game' },
            { value: 'tot', label: 'Totals' },
          ]}
          value={p.showAverages ? 'avg' : 'tot'}
          onChange={(v) => p.onShowAverages(v === 'avg')}
        />
        {p.showSortReset && (
          <PhoneButton size="sm" aria-label="Reset sort" onClick={p.onResetSort}>
            Reset
          </PhoneButton>
        )}
      </div>
      <div className="mr-row">
        <ChipRow label="Period">
          {PERIODS.map((o) => (
            <Chip key={o.value} selected={p.timePeriod === o.value} onClick={() => p.onTimePeriod(o.value)}>
              {o.label}
            </Chip>
          ))}
          <Chip selected={p.timePeriod === 'custom'} aria-expanded={customOpen} onClick={() => setCustomOpen((v) => !v)}>
            📆 Custom
          </Chip>
        </ChipRow>
      </div>
      {p.timePeriod === 'custom' && p.customRange && !customOpen && (
        <div className="mr-row">
          <Chip
            removable
            aria-label={`Clear custom range ${fmtRange(p.customRange.start)} – ${fmtRange(p.customRange.end)}`}
            onClick={() => {
              p.onCustomRange(null)
              p.onTimePeriod('season')
            }}
          >
            {fmtRange(p.customRange.start)} – {fmtRange(p.customRange.end)}
          </Chip>
        </div>
      )}
      {customOpen && (
        <PhoneCard>
          <DateRangePicker
            seasonStart={p.seasonStart}
            initialStart={p.customRange?.start ?? ''}
            initialEnd={p.customRange?.end ?? ''}
            onApply={(range) => {
              p.onCustomRange(range)
              p.onTimePeriod('custom')
              setCustomOpen(false)
            }}
          />
        </PhoneCard>
      )}
      {p.timePeriod === 'custom' && p.customRange && (
        <div className="mr-tm-notice">
          <CoverageNotice requestedStart={p.customRange.start} requestedEnd={p.customRange.end} actualStart={p.team.actual_start} actualEnd={p.team.actual_end} />
        </div>
      )}
      {!p.team.players ? (
        <PhoneCard>
          <span className="mr-meta">Roster data is currently unavailable. Team stats are from the last known snapshot.</span>
        </PhoneCard>
      ) : (
        <div className="mr-tm-table">
          <PhoneTable aria-label="Roster stats" boxClassName="mr-noscroll" box={{ role: 'region', 'aria-label': 'Roster stats', tabIndex: 0 }}>
            <thead>
              <tr>
                <Th label="SLOT" sortKey="lineup_slot" className="mr-l" {...sortProps} />
                <Th label="PLAYER" sortKey="player_name" pinned {...sortProps} />
                <Th label="STATUS" className="mr-l" />
                <th scope="col" className="mr-c">
                  <label className="mr-th-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    INCL
                    <Checkbox className="mr-tm-check" checked={p.allIncluded} onChange={p.onToggleAll} aria-label="Include all players" />
                  </label>
                </th>
                <Th label="POS" sortKey="positions" className="mr-l" {...sortProps} />
                <Th label="PRO" sortKey="pro_team" className="mr-l" {...sortProps} />
                {p.statColumns.map((c) => (
                  <Th key={c.key} label={c.label} sortKey={c.key} {...sortProps} />
                ))}
              </tr>
            </thead>
            <tbody>
              {p.players.map((pl, i) => {
                const noData = pl.has_data === false
                return (
                  <tr key={`${pl.player_id ?? pl.player_name}-${i}`}>
                    <td className="mr-l">{slotOf(pl.lineup_slot)}</td>
                    <th scope="row" className="mr-pin">
                      <NameCell name={pl.player_name} id={pl.player_id} />
                    </th>
                    <StatusCell injury={injuryBadgeFor(injuryBadges, pl.player_name)} />
                    <td className="mr-c">
                      <Checkbox
                        className="mr-tm-check"
                        checked={!noData && p.isIncluded(pl.player_name)}
                        disabled={noData}
                        onChange={() => p.onToggleIncluded(pl.player_name)}
                        aria-label={`Include ${pl.player_name} in team average`}
                        title={noData ? 'Excluded from average — no data for this range' : undefined}
                      />
                    </td>
                    <td className="mr-l">{pl.positions.join('/')}</td>
                    <td className="mr-l">{pl.pro_team}</td>
                    {noData ? (
                      <td className="mr-nodata" colSpan={p.statColumns.length} title="Not available for a custom range — try Last 7/15/30/Season">
                        No data for this range
                      </td>
                    ) : (
                      p.statColumns.map((c) => (
                        <td key={c.key} style={cellStyle(pl.player_id, c.key as RosterStatColumnKey)}>
                          {formatStatCell(pl, c.key)}
                        </td>
                      ))
                    )}
                  </tr>
                )
              })}
              <tr className="mr-sum">
                <th scope="row" className="mr-pin" colSpan={2}>
                  {p.showAverages ? 'Avg' : 'Total'} ({p.periodLabel})
                </th>
                <td className="mr-l" colSpan={4}>
                  {p.includedCount} players
                </td>
                {p.statColumns.map((c) => (
                  <td key={c.key}>
                    {c.key === 'rank' || c.key === 'usg_pct'
                      ? '—'
                      : c.key === 'gp'
                        ? avg.gp
                        : isPct(c.key)
                          ? `${(avg[c.key] * 100).toFixed(2)}%`
                          : p.formatStat(avg[c.key], p.showAverages ? 1 : avg.gp)}
                  </td>
                ))}
              </tr>
            </tbody>
          </PhoneTable>
        </div>
      )}
      {/* Only the # column follows the weights: the stripe names them, this says where. */}
      <FollowsWeights />
      <span className="mr-meta">
        Tap a header to sort. Untick INCL to leave a player out of the team row.
        {weighted && ' # is the league rank with your category weights.'}
      </span>
    </>
  )
}
