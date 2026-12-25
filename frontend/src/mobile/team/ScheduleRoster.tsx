import { SCHEDULE_HORIZONS, type ScheduleHorizon } from '../../components/PlayerWeekColumns'
import type { MobileTeamDetailProps } from './types'
import { Segmented, ChipRow, Chip, PhoneCard, PhoneTable } from '../../ui'
import { Th, NameCell } from './rosterCells'
import { slotOf } from './slotOf'
import { PlayerHeadshot } from '../../components/PlayerHeadshot'
import PlayerNameLink from '../../components/PlayerNameLink'

// ── Schedule ───────────────────────────────────────────────────────────────

const HORIZONS = SCHEDULE_HORIZONS.map((h) => ({ value: String(h) as `${ScheduleHorizon}`, label: `${h} days` }))

export function ScheduleRoster(p: MobileTeamDetailProps) {
  const sortProps = { sortBy: p.sortBy, sortOrder: p.sortOrder, onSort: p.onSort }
  return (
    <>
      <Segmented
        label="Schedule days"
        size="sm"
        options={HORIZONS}
        value={String(p.horizon) as `${ScheduleHorizon}`}
        onChange={(v) => p.onHorizon(Number(v) as ScheduleHorizon)}
      />
      <ChipRow label="Day">
        {p.weekDays.map((d) => (
          <Chip key={d.date} selected={d.date === p.focusDate} onClick={() => p.onFocusDate(d.date)}>
            {d.weekday} {d.label}
          </Chip>
        ))}
      </ChipRow>
      <PhoneCard title={`Who plays${p.whoPlaysHeading ? ` · ${p.whoPlaysHeading}` : ''}?`}>
        {p.whoPlays.length === 0 ? (
          <span className="mr-meta">No games for your roster this day.</span>
        ) : (
          <ul className="mr-tm-who">
            {p.whoPlays.map((pl) => {
              const b2b = p.focusDate ? p.isBackToBackOn(pl.pro_team, p.focusDate) : false
              return (
              <li key={pl.player_id ?? pl.player_name}>
                {slotOf(pl.lineup_slot)}
                <PlayerHeadshot playerId={pl.player_id} size={26} />
                <PlayerNameLink name={pl.player_name} playerId={pl.player_id} />
                {b2b ? <span className="mr-b2b-mark" title="Back-to-back game">B2B</span> : null}
                <span className="mr-meta">
                  {pl.pro_team} vs {p.focusDate ? p.opponentOn(pl.pro_team, p.focusDate) : ''}
                </span>
              </li>
              )
            })}
          </ul>
        )}
      </PhoneCard>
      {!p.team.players ? (
        <PhoneCard>
          <span className="mr-meta">Roster data is currently unavailable.</span>
        </PhoneCard>
      ) : (
        <div className="mr-tm-table">
          <PhoneTable aria-label="Roster schedule" boxClassName="mr-noscroll" box={{ role: 'region', 'aria-label': 'Roster schedule', tabIndex: 0 }}>
            <thead>
              <tr>
                <Th label="SLOT" sortKey="lineup_slot" className="mr-l" {...sortProps} />
                <Th label="PLAYER" sortKey="player_name" pinned {...sortProps} />
                <Th label="POS" sortKey="positions" className="mr-l" {...sortProps} />
                <Th label="PRO" sortKey="pro_team" className="mr-l" {...sortProps} />
                {p.weekDays.map((d) => (
                  <th key={d.date} scope="col" className={`mr-c ${d.date === p.focusDate ? 'mr-focus' : ''}`.trim()}>
                    <button type="button" className="mr-th-btn" onClick={() => p.onFocusDate(d.date)} aria-pressed={d.date === p.focusDate}>
                      <span className="mr-th-day">
                        {d.weekday.toUpperCase()}
                        <i>{d.label}</i>
                      </span>
                    </button>
                  </th>
                ))}
                <Th label="GAMES" sortKey="week_games" className="mr-c" {...sortProps} />
              </tr>
            </thead>
            <tbody>
              {p.players.map((pl, i) => (
                <tr key={`${pl.player_id ?? pl.player_name}-${i}`}>
                  <td className="mr-l">{slotOf(pl.lineup_slot)}</td>
                  <th scope="row" className="mr-pin">
                    <NameCell name={pl.player_name} id={pl.player_id} />
                  </th>
                  <td className="mr-l">{pl.positions.join('/')}</td>
                  <td className="mr-l">{pl.pro_team}</td>
                  {p.weekDays.map((d) => {
                    const opp = p.opponentOn(pl.pro_team, d.date)
                    const b2b = p.isBackToBackOn(pl.pro_team, d.date)
                    const tone = [d.date === p.focusDate ? 'mr-focus' : '', b2b && opp ? 'mr-b2b' : ''].filter(Boolean).join(' ')
                    return (
                      <td key={d.date} className={`mr-c ${tone}`.trim()}>
                        {opp ? `vs ${opp}` : ''}
                      </td>
                    )
                  })}
                  <td className="mr-c">
                    <b>{p.gamesIn(pl.pro_team)}</b>
                  </td>
                </tr>
              ))}
              <tr className="mr-sum">
                <th scope="row" className="mr-pin" colSpan={2}>Roster</th>
                <td className="mr-l" colSpan={2 + p.weekDays.length + 1}>
                  {p.players.filter((x) => x.has_data !== false).length} players
                </td>
              </tr>
            </tbody>
          </PhoneTable>
        </div>
      )}
      <span className="mr-meta">Who plays each day; tap a day to see who plays and to highlight its column.</span>
    </>
  )
}
