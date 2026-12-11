// Phone mockup: Trends → Shooting · Season in the mobile redesign (mobile/trends/MobileTrends),
// upgraded in place. Same chips, search row, Baseline switch and DataTable as today's phone page;
// new: "How unusual" (the luck test as a small picture) and Makes vs league. Sample data.
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Chip, ChipRow, DataTable, FilterGroup, FilterSearchRow, Segmented, type Column, type SortState } from '../../../mobile/ui'
import '../../../mobile/trends/trends.css'
import { TABS } from '../../../utils/trendsShared'
import { RangeLegend, RangeStrip } from '../bits'
import { luckSigma, signed, verdict } from '../format'
import { BASELINE_CHOICES, BOARD, SAMPLE_AS_OF, type BoardPlayer, type BoardRow } from '../sampleData'

const MAKES: Record<BoardRow['stat'], string> = { 'FG%': 'FGM', '3P%': '3PM', 'FT%': 'FTM' }

type Row = BoardRow & { b: number; dev: number; sigma: number; ifn: number }
type Line = { p: BoardPlayer; r: Row; first: boolean }

/** Sort keys. Each player sits at his biggest gap; the signed value of that row orders the players. */
const KEY: Record<string, (r: Row) => number> = {
  season: r => r.seasonPct,
  dev: r => r.dev,
  sigma: r => r.sigma,
  making: r => r.shotMaking ?? -Infinity,
  ifn: r => r.ifn,
}

function NewBadge() {
  return <span className="ml-1 rounded bg-blue-100 dark:bg-blue-900/40 px-1 py-px text-[9px] font-bold text-blue-700 dark:text-blue-300">NEW</span>
}

export default function PhoneBoardPage() {
  const [choice, setChoice] = useState('0')
  const [hide, setHide] = useState(false)
  const [sort, setSort] = useState<SortState>({ key: 'dev', dir: 'desc' })
  const c = Number(choice)

  const lines = useMemo(() => {
    const key = KEY[sort.key] ?? KEY.dev
    const dir = sort.dir === 'asc' ? 1 : -1
    return BOARD
      .map(p => ({
        p,
        rows: p.rows
          .map((r): Row => {
            const b = r.base[c]
            return { ...r, b, dev: r.seasonPct - b, sigma: luckSigma(r.seasonPct, b, r.att), ifn: ((b - r.seasonPct) / 100) * r.attPerGame }
          })
          .filter(r => !hide || Math.abs(r.sigma) >= 1.5)
          .sort((a, b) => Math.abs(b.dev) - Math.abs(a.dev)),
      }))
      .filter(g => g.rows.length > 0)
      .sort((a, b) => (key(a.rows[0]) - key(b.rows[0])) * dir)
      .flatMap(g => g.rows.map((r, i): Line => ({ p: g.p, r, first: i === 0 })))
  }, [c, hide, sort])

  // today's phone page opens on the first chips; scroll the selected tab into view
  useEffect(() => {
    document.querySelector('[aria-label="Trend type"] [aria-pressed="true"]')?.scrollIntoView({ inline: 'center', block: 'nearest' })
  }, [])

  const sortable = (key: string, header: ReactNode, headerLabel: string) => ({ key, header, headerLabel, sortable: true })
  const cols: Column<Line>[] = [
    {
      ...sortable('player', 'PLAYER', 'Player'), sortable: false, pinned: true, align: 'left',
      cell: l => (l.first
        ? <span className="mr-tr-name">{l.p.name}{l.p.injured && <span className="mr-pill mr-square mr-pill-out">OUT</span>}</span>
        : <span className="mr-tr-sub">↳</span>),
    },
    {
      key: 'stat', header: 'STAT', headerLabel: 'Shooting category', align: 'left',
      cell: l => <span className="font-semibold">{l.r.stat}<span className="block text-[10.5px] font-normal text-mr-faint">{l.r.attPerGame.toFixed(1)} att/g</span></span>,
    },
    {
      // on a phone the Baseline % rides under the gap, so the new columns start on the first screen
      ...sortable('dev', 'VS BASELINE', `Gap to the Baseline (${BASELINE_CHOICES[c].toLowerCase()})`),
      cell: l => (
        <span>
          <span className={`mr-tr-delta ${l.r.dev >= 0 ? 'mr-tr-good' : 'mr-tr-bad'}`}>{l.r.dev >= 0 ? '▲' : '▼'} {signed(l.r.dev, 1)}%</span>
          <span className="block text-[10.5px] font-normal text-mr-faint">from {l.r.b.toFixed(1)}%</span>
        </span>
      ),
    },
    {
      ...sortable('sigma', <>HOW UNUSUAL<NewBadge /></>, 'How unusual: season % against the Baseline for this many attempts'),
      cell: l => {
        const out = Math.abs(l.r.sigma) >= 1.5
        return (
          <span className="inline-flex items-center gap-1.5" title={verdict(l.r.sigma)}>
            <RangeStrip className="h-4 w-16" min={-3} max={3} bandLo={-1.5} bandHi={1.5} baseline={0} value={l.r.sigma} outside={out} />
            <span className={`text-[11px] ${out ? 'font-semibold' : 'mr-tr-sub'}`}>{signed(l.r.sigma, 1)}σ</span>
          </span>
        )
      },
    },
    { ...sortable('season', 'SEASON%', 'Season percentage'), cell: l => <span>{l.r.seasonPct.toFixed(1)}%<span className="block text-[10.5px] font-normal text-mr-faint">{l.r.made}/{l.r.att}</span></span> },
    {
      ...sortable('making', <>MAKES VS LEAGUE<NewBadge /></>, 'Makes vs the league on the same shots, eFG% points, FG% rows only'),
      cell: l => {
        if (l.r.shotMaking === undefined) return <span className="mr-tr-sub">—</span>
        const q = l.r.xefgChange ?? 0
        return (
          <span>
            <span className={`mr-tr-delta ${l.r.shotMaking >= 0 ? 'mr-tr-good' : 'mr-tr-bad'}`}>{signed(l.r.shotMaking, 1)}</span>
            <span className="block text-[10.5px] font-normal text-mr-faint">{Math.abs(q) < 1 ? 'same shots' : q > 0 ? 'easier shots' : 'harder shots'}</span>
          </span>
        )
      },
    },
    {
      ...sortable('ifn', 'IF IT NORMALIZES', 'Makes per game if it normalizes'),
      cell: l => <span className={l.r.ifn >= 0 ? 'mr-tr-good' : 'mr-tr-bad'}>{signed(l.r.ifn, 2)} {MAKES[l.r.stat]}/g</span>,
    },
    {
      key: 'owner', header: 'OWNER', headerLabel: 'Fantasy owner', align: 'left',
      cell: l => (!l.first ? '' : l.p.owner === 'FA' ? <span className="mr-pill mr-fa mr-pill-fa">FA</span> : <span className="mr-tr-owner">{l.p.owner}</span>),
    },
  ]

  return (
    <div className="mr-root mr-page mr-trends min-h-screen" style={{ paddingTop: 24, paddingBottom: 32 }}>
      <div>
        <h1 className="mr-h1">📈 Trends</h1>
        <p className="mr-meta">Whose situation just changed: minutes, usage, scoring categories, shooting.</p>
      </div>
      <ChipRow label="Trend type">
        {TABS.map(([key, label]) => <Chip key={key} selected={key === 'shooting-season'}>{label}</Chip>)}
      </ChipRow>
      <FilterSearchRow search="" onSearchChange={() => {}} placeholder="Search player…" activeCount={0} onOpenFilters={() => {}} />
      <div className="mr-two mr-tr-seg2">
        <Segmented size="sm" label="Activity window" value="15" onChange={() => {}}
          options={[{ value: '7', label: '7d' }, { value: '15', label: '15d' }, { value: '30', label: '30d' }, { value: 'custom', label: '📆 Custom' }]} />
        <Segmented size="sm" label="Players" value="all" onChange={() => {}}
          options={[{ value: 'all', label: 'All' }, { value: 'fa', label: 'FA' }, { value: 'rostered', label: 'Rostered' }, { value: 'mine', label: 'My team' }]} />
      </div>
      <FilterGroup label="Baseline">
        <Segmented size="sm" label="Baseline" value={choice} onChange={setChoice}
          options={BASELINE_CHOICES.map((t, i) => ({ value: String(i), label: t }))} />
      </FilterGroup>
      <ChipRow label="Show">
        <Chip selected={hide} onClick={() => setHide(h => !h)}>Hide normal ups and downs</Chip>
      </ChipRow>
      <RangeLegend />

      <DataTable caption="Shooting trends" columns={cols} rows={lines} rowKey={l => `${l.p.id}-${l.r.stat}`}
        sort={sort} onSortChange={setSort} isHighlighted={l => Boolean(l.p.myTeam)} className="mr-tr-scroll"
        empty={<span className="mr-tr-empty">No players match current filters.</span>} />

      <p className="mr-meta">
        How unusual: his season % against his Baseline for this many attempts; the grey band is where luck alone puts him about 7 times in 8.
        Makes vs league: ESPN play-by-play, FG% only. If it normalizes: today's column, unchanged. Sample: Hawks, {SAMPLE_AS_OF}; owners made up.
      </p>
    </div>
  )
}
