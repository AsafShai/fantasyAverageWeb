import { Fragment, useId, type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router'
import { WithWithoutShareButton } from '../../components/share/WithWithoutShareCard'
import { withoutModeLabel } from '../../components/share/withWithoutMessage'
import { formatStat, type TeammateRow } from '../../utils/withWithout'
import { PlayerGameLog } from './WithWithoutGames'
import { zText } from './format'
import { Delta, Icon, Kind, Portrait, Segmented, ZChange } from './primitives'
import { Z_SORTS, type WithWithoutState } from './useWithWithout'
import { POSITIONS } from '../../utils/playerList'
import { Table } from '../../ui'

function Toolbar({ s, title }: { s: WithWithoutState; title: string }) {
  const allSorts = [
    ...Z_SORTS,
    { key: 'name', label: 'Player name' },
    { key: 'gpw', label: 'Games with' },
    { key: 'gpwo', label: 'Games without' },
    ...s.columns.map(cat => ({ key: cat, label: cat })),
  ]
  return (
    <div className="ww-toolbar">
      <div className="ww-section-title">
        <div>
          <h2 id={title}>Teammate impact</h2>
          <p className="ww-muted">Per-game stats. Change = without minus with.</p>
        </div>
        <span className="ww-count" role="status">{s.rows.length} {s.rows.length === 1 ? 'teammate' : 'teammates'}</span>
      </div>
      <div className="ww-display-controls">
        <div className="ww-field">
          <span className="ww-label">Stat cells</span>
          <Segmented label="Stat cells" value={s.cellMode} onChange={s.setCellMode} options={[['delta', 'Change'], ['with', 'With'], ['without', 'Without']]} />
        </div>
        <div className="ww-field">
          <span className="ww-label">Layout</span>
          <Segmented label="Layout" value={s.layout} onChange={s.setLayout} options={[['cards', 'Cards'], ['table', 'Table']]} />
        </div>
        {s.layout === 'cards' && (
          <label className="ww-field ww-sort-field">
            <span className="ww-label">Sort by</span>
            <select value={s.sort} onChange={event => s.setSort(event.target.value)}>
              {allSorts.map(sort => <option key={sort.key} value={sort.key}>{sort.label}</option>)}
            </select>
          </label>
        )}
      </div>
      <div className="ww-filter-row" role="group" aria-label="Filter teammates">
        <button type="button" className="ww-action" aria-pressed={s.faOnly} onClick={() => s.setFaOnly(!s.faOnly)}>Free agents</button>
        {s.myTeamId != null && <button type="button" className="ww-action" aria-pressed={s.mineOnly} onClick={() => s.setMineOnly(!s.mineOnly)}>My team</button>}
        <button type="button" className="ww-action" aria-pressed={s.minGames} onClick={() => s.setMinGames(!s.minGames)}>{s.smallSample}+ games without</button>
        <div className="ww-filter-row" role="group" aria-label="Position">
          {POSITIONS.map(pos => (
            <button key={pos} type="button" className="ww-action" aria-pressed={s.positions.includes(pos)}
              onClick={() => s.setPositions(s.positions.includes(pos) ? s.positions.filter(p => p !== pos) : [...s.positions, pos])}>
              {pos}
            </button>
          ))}
        </div>
        {!s.zReady && <span className="ww-muted ww-z-status">Loading Player Rankings for Z…</span>}
      </div>
    </div>
  )
}

function Identity({ row, mine, size, position }: { row: TeammateRow; mine: boolean; size: number; position: string }) {
  const { player } = row
  return (
    <div className="ww-identity">
      <Portrait player={player} size={size} />
      <div>
        <strong className="ww-player-name">{player.name}</strong>
        <span className="ww-owner">{[position, player.owner?.name ?? 'Free agent'].filter(Boolean).join(' · ')}</span>
        {(mine || row.small) && <span className="ww-meta-line ww-player-tags">
          {mine && <span className="ww-badge" data-tone="with">Your roster</span>}
          {row.small && <span className="ww-badge" data-tone="without">Small sample</span>}
        </span>}
      </div>
    </div>
  )
}

function StatValue({ s, row, cat }: { s: WithWithoutState; row: TeammateRow; cat: string }) {
  if (s.cellMode === 'delta') return <Delta cat={cat} value={row.deltas[cat]} reverse={s.reverse} />
  const values = s.cellMode === 'with' ? row.withVals : row.withoutVals
  return <strong className="ww-num">{formatStat(cat, values[cat])}</strong>
}

function RowActions({ s, row, panelId, table = false }: { s: WithWithoutState; row: TeammateRow; panelId: string; table?: boolean }) {
  const id = row.player.player_id
  const open = s.isOpen(id)
  return (
    <div className="ww-row-actions">
      <button type="button" className="ww-action ww-details-button" aria-expanded={open} aria-controls={open ? panelId : undefined}
        aria-label={`${open ? 'Hide' : 'Show'} details for ${row.player.name}`} onClick={() => s.toggleRow(id)}>
        {open ? 'Hide details' : 'Details'} <Icon name="chevron" />
      </button>
      {s.split && s.season && (
        <WithWithoutShareButton sheet={table} row={row} evenRow={s.evenRow(row)} weights={s.weights} columns={s.columns}
          compared={s.picked.map(({ player_id, name }) => ({ player_id, name }))}
          modeLabel={withoutModeLabel(s.picked.length, s.mode)} teamAbbr={s.season.abbr}
          season={s.season.season} period={s.periodLabel} position={s.positionLabel(id)} />
      )}
    </div>
  )
}

function ComparisonDetails({ s, row, id }: { s: WithWithoutState; row: TeammateRow; id: string }) {
  const playerId = row.player.player_id
  const logOpen = s.isLogOpen(playerId)
  return (
    <section className="ww-details" id={id} aria-label={`${row.player.name} split details`}>
      <h3>Per-game breakdown</h3>
      <Table size="own" head="own" className="ww-breakdown-table" caption="With and without averages by stat" boxClassName="ww-breakdown">
        <thead><tr><th scope="col">Stat</th><th scope="col"><Kind kind="with" /></th><th scope="col"><Kind kind="without" /></th><th scope="col">Change</th></tr></thead>
        <tbody>
          {s.columns.map(cat => (
            <tr key={cat} data-active={s.sort === cat || undefined}>
              <th scope="row">{cat}</th>
              <td>{formatStat(cat, row.withVals[cat])}</td>
              <td>{formatStat(cat, row.withoutVals[cat])}</td>
              <td><Delta cat={cat} value={row.deltas[cat]} reverse={s.reverse} /></td>
            </tr>
          ))}
          <tr><th scope="row">Z</th><td>{zText(row.zWith)}</td><td>{zText(row.zWithout)}</td><td><ZChange value={row.zDelta} /></td></tr>
        </tbody>
      </Table>
      <div className="ww-filter-row ww-detail-actions">
        <button type="button" className="ww-action" aria-expanded={logOpen} onClick={() => s.toggleLog(playerId)}>
          <Icon name="calendar" />Game-by-game log
        </button>
        <Link className="ww-action" to={`/player/${playerId}`}>Player profile <Icon name="arrow" /></Link>
        <button type="button" className="ww-action" onClick={() => s.openTrade(row.player)}>Open in Trade Analyzer <Icon name="arrow" /></button>
      </div>
      {logOpen && <PlayerGameLog s={s} row={row} />}
    </section>
  )
}

function PlayerCard({ s, row }: { s: WithWithoutState; row: TeammateRow }) {
  const panelId = useId()
  const open = s.isOpen(row.player.player_id)
  const mine = s.myTeamId != null && row.player.owner?.team_id === s.myTeamId
  const statColumns = (limit: number) => Math.ceil(s.columns.length / Math.ceil(s.columns.length / limit))
  return (
    <article className="ww-player-card" data-mine={mine || undefined} aria-label={row.player.name}>
      <div className="ww-card-title">
        <Identity row={row} mine={mine} size={48} position={s.positionLabel(row.player.player_id)} />
        <div className="ww-impact" data-active={s.sort === 'zd' || undefined}><span className="ww-label">Z change</span><ZChange value={row.zDelta} /></div>
      </div>
      <dl className="ww-player-splits">
        {([
          { key: 'with', sort: 'zw', z: row.zWith, games: row.withGroup.games },
          { key: 'without', sort: 'zwo', z: row.zWithout, games: row.withoutGroup.games },
        ] as const).map(group => (
          <div className="ww-player-split" key={group.key} data-active={s.sort === group.sort || s.sort === (group.key === 'with' ? 'gpw' : 'gpwo') || undefined}>
            <dt><Kind kind={group.key} /></dt>
            <dd className="ww-num"><strong>{zText(group.z)}</strong> Z</dd>
            <dd className="ww-split-gp ww-num">{group.games} {group.games === 1 ? 'game' : 'games'}</dd>
          </div>
        ))}
      </dl>
      {!open && <dl className="ww-player-stats" style={{ '--ww-stat-cols': statColumns(5), '--ww-stat-cols-compact': statColumns(4) } as CSSProperties}>
        {s.columns.map(cat => (
          <div key={cat} data-active={s.sort === cat || undefined}>
            <dt>{cat}</dt>
            <dd><StatValue s={s} row={row} cat={cat} /></dd>
          </div>
        ))}
      </dl>}
      <RowActions s={s} row={row} panelId={panelId} />
      {open && <ComparisonDetails s={s} row={row} id={panelId} />}
    </article>
  )
}

function SortHeader({ s, sort, children, tip }: { s: WithWithoutState; sort: string; children: ReactNode; tip: string }) {
  const active = s.sort === sort
  const ascending = sort === 'name' || s.reverse.has(sort)
  return (
    <th scope="col" aria-sort={active ? ascending ? 'ascending' : 'descending' : undefined} data-active={active || undefined}>
      <button type="button" title={tip} onClick={() => s.setSort(sort)}>
        {children}{active && <span aria-hidden="true">{ascending ? '↑' : '↓'}</span>}
      </button>
    </th>
  )
}

function ComparisonTable({ s }: { s: WithWithoutState }) {
  const tableId = useId()
  return (
    <div className="ww-table-wrap">
      <p className="ww-table-hint ww-muted">Select a column to sort. Scroll sideways for more stats.</p>
      <Table size="own" head="own" className="ww-table ww-results-table" caption="Teammate comparisons with and without selected players" box={{ role: 'region', 'aria-label': 'Teammate comparison table', tabIndex: 0 }} boxClassName="ww-scroll ww-results-scroll">
        <thead>
          <tr>
            <SortHeader s={s} sort="name" tip="Sort by player name">Player</SortHeader>
            <SortHeader s={s} sort="gpw" tip="Games the teammate played in the with group">GP with</SortHeader>
            <SortHeader s={s} sort="gpwo" tip="Games the teammate played in the without group">GP w/o</SortHeader>
            {Z_SORTS.map(sort => <SortHeader key={sort.key} s={s} sort={sort.key} tip={sort.tip}>{sort.label}</SortHeader>)}
            {s.columns.map(cat => <SortHeader key={cat} s={s} sort={cat} tip={`Sort by ${cat}`}>{cat}</SortHeader>)}
          </tr>
        </thead>
        <tbody>
          {s.rows.map(row => {
            const id = row.player.player_id
            const panelId = `${tableId}-${id}`
            const mine = s.myTeamId != null && row.player.owner?.team_id === s.myTeamId
            return (
              <Fragment key={id}>
                <tr data-mine={mine || undefined}>
                  <th scope="row" data-active={s.sort === 'name' || undefined}>
                    <Identity row={row} mine={mine} size={36} position={s.positionLabel(id)} />
                    <RowActions s={s} row={row} panelId={panelId} table />
                  </th>
                  <td data-active={s.sort === 'gpw' || undefined}>{row.withGroup.games}</td>
                  <td data-active={s.sort === 'gpwo' || undefined}>{row.withoutGroup.games}</td>
                  <td data-active={s.sort === 'zw' || undefined}>{zText(row.zWith)}</td>
                  <td data-active={s.sort === 'zwo' || undefined}>{zText(row.zWithout)}</td>
                  <td data-active={s.sort === 'zd' || undefined}><ZChange value={row.zDelta} /></td>
                  {s.columns.map(cat => <td key={cat} data-active={s.sort === cat || undefined}><StatValue s={s} row={row} cat={cat} /></td>)}
                </tr>
                {s.isOpen(id) && <tr><td className="ww-expanded-cell" colSpan={6 + s.columns.length}>
                  <div className="ww-expanded-width"><ComparisonDetails s={s} row={row} id={panelId} /></div>
                </td></tr>}
              </Fragment>
            )
          })}
        </tbody>
      </Table>
    </div>
  )
}

export default function WithWithoutResults({ s }: { s: WithWithoutState }) {
  const title = useId()
  const counts = s.split?.counts
  const missing = counts?.without === 0 ? 'without' : counts?.with === 0 ? 'with' : null
  const tryAnySat = missing === 'without' && s.mode === 'all' && s.picked.length > 1
  return (
    <section className="ww-panel ww-results" aria-labelledby={title}>
      <Toolbar s={s} title={title} />
      {s.hiddenSmall > 0 && (
        <div className="ww-sample-note">
          <span>{s.hiddenSmall} {s.hiddenSmall === 1 ? 'player' : 'players'} hidden: fewer than {s.smallSample} games without.</span>
          <button type="button" className="ww-link" onClick={() => s.setMinGames(false)}>Show them</button>
        </div>
      )}
      {!s.rows.length ? (
        <div className="ww-empty" role="status">
          <strong>{missing ? `No “${missing}” games in this split` : 'No teammates match these filters'}</strong>
          {tryAnySat && <p>Try “{s.picked.length > 2 ? 'Any sat' : 'Either sat'}” or remove a player.</p>}
          {missing && s.dates && <p>A longer period may have some.</p>}
        </div>
      ) : s.layout === 'table' ? <ComparisonTable s={s} /> : (
        <div className="ww-card-grid">{s.rows.map(row => <PlayerCard s={s} row={row} key={row.player.player_id} />)}</div>
      )}
      <details className="ww-method">
        <summary>How to read these numbers <Icon name="chevron" /></summary>
        <p>Each row only counts games that teammate played. Z is the Player Rankings score for each split, using per-game stats and your category weights from Settings. It is measured against the full season’s players, whatever the period. FG% and FT% use combined makes over attempts. These splits show a difference, not what caused it.</p>
      </details>
    </section>
  )
}
