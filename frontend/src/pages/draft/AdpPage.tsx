import { memo, useCallback, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { useGetAdpQuery, useLazyGetAdpQuery } from '../../store/api/fantasyApi'
import { usePersistedState } from '../../hooks/usePersistedState'
import { useBlendSites } from '../../hooks/useBlendSites'
import BlendWeightsPanel from '../../components/draft/BlendWeightsPanel'
import { useDebounce } from '../../hooks/useDebounce'
import { useIsBelowLg } from '../../hooks/useIsBelowLg'
import { getErrorMessage } from '../../utils/errorMessage'
import LoadingSpinner from '../../components/LoadingSpinner'
import ErrorMessage from '../../components/ErrorMessage'
import PlayerIdentityCell from '../../components/draft/PlayerIdentityCell'
import PaginationBar from '../../components/draft/PaginationBar'
import AdpPlayerSheet from '../../components/draft/AdpPlayerSheet'
import { resolvePageSize, type PageSize } from '../../utils/pagination'
import {
  BLEND_LABEL,
  DEFAULT_DRAFT_METRIC,
  SITE_LABEL,
  adpDeltaClass,
  blendValue,
  formatAdp,
  formatUpdatedAt,
  isAdpSite,
  siteValue,
  spreadValue,
  type AdpSiteKey,
} from '../../utils/adp'
import { downloadCsv, rankingsExportRows, toCsv } from '../../utils/draftCsv'
import type { AdpMetric, AdpPlayer, AdpResponse, ProviderMeta } from '../../types/api'
import { Heading, Card, Toggle, TextInput, Select, Button, SortHeader, ARROWS, Table, MenuItem, Checkbox } from '../../ui'
import FooterStat from '../../components/draft/FooterStat'

type SortKey = 'blend' | 'spread' | 'name' | 'team' | AdpSiteKey

const POSITIONS = ['PG', 'SG', 'SF', 'PF', 'C'] as const

const SORT_LABEL: Record<SortKey, string> = {
  blend: 'Blend',
  spread: 'Spread',
  name: 'Name',
  team: 'Team',
  espn: 'ESPN',
  fantrax: 'Fantrax',
  sleeper: 'Sleeper',
  yahoo: 'Yahoo',
}

const AdpMobileCard = memo(function AdpMobileCard({
  player,
  metric,
  sites,
  listRank,
  onOpen,
}: {
  player: AdpPlayer
  metric: AdpMetric
  sites: AdpSiteKey[]
  listRank: number
  onOpen: (id: string) => void
}) {
  const blend = blendValue(player, metric)
  const blendRank = metric === 'adp' ? player.blend_rank : player.ranking_blend_rank
  return (
    <MenuItem
      onClick={() => onOpen(player.id)}
      className="border-b border-line-soft bg-surface py-2.5 text-base text-ink"
    >
      <div className="flex items-center gap-2">
        <div className="w-6 shrink-0 text-right tabular-nums text-sm font-semibold text-ink-3">
          {listRank}
        </div>
        <div className="min-w-0 flex-1">
          <PlayerIdentityCell
            name={player.name}
            playerId={player.espn_id}
            photoUrl={player.photo_url}
            teamAbbr={player.team_abbr}
            positions={player.positions}
            link={false}
          />
        </div>
      </div>
      <div className="mt-2 grid grid-cols-3 gap-x-1 gap-y-1.5 rounded-md bg-tint-blue ring-1 ring-inset ring-line-blue py-1.5 px-0.5">
        {sites.map((site) => {
          const value = siteValue(player, site, metric)
          return (
            <FooterStat
              key={site}
              label={SITE_LABEL[site]}
              sub={metric === 'adp' && player[site].rank != null ? String(player[site].rank) : null}
              className={adpDeltaClass(value, blend)}
            >
              {formatAdp(value)}
            </FooterStat>
          )
        })}
        <FooterStat
          label="Blend"
          sub={blendRank != null ? String(blendRank) : null}
          className="font-semibold text-ink-2"
        >
          {formatAdp(blend)}
        </FooterStat>
        <FooterStat label="Spread" className="text-ink-4">{formatAdp(spreadValue(player, metric))}</FooterStat>
      </div>
    </MenuItem>
  )
})

const AdpTableRow = memo(function AdpTableRow({
  player,
  metric,
  sites,
  listRank,
}: {
  player: AdpPlayer
  metric: AdpMetric
  sites: AdpSiteKey[]
  listRank: number
}) {
  const blend = blendValue(player, metric)
  return (
    <tr className="border-b border-line-soft hover:bg-sunken">
      <td className="text-right text-muted">{listRank}</td>
      <th scope="row" className="ui-row-name sticky left-0 z-10 bg-surface">
        <PlayerIdentityCell
          name={player.name}
          playerId={player.espn_id}
          photoUrl={player.photo_url}
          teamAbbr={player.team_abbr}
          positions={player.positions}
        />
      </th>
      {sites.map((site) => {
        const value = siteValue(player, site, metric)
        return (
          <td key={site} className={`text-right ${adpDeltaClass(value, blend)}`}>
            <div>{formatAdp(value)}</div>
            {metric === 'adp' && player[site].rank != null ? (
              <div className="text-3xs text-faint font-normal">#{player[site].rank}</div>
            ) : null}
          </td>
        )
      })}
      <td className="text-right font-semibold">
        {formatAdp(blend)}
        {(metric === 'adp' ? player.blend_rank : player.ranking_blend_rank) != null ? (
          <div className="text-3xs text-faint font-normal">
            #{metric === 'adp' ? player.blend_rank : player.ranking_blend_rank}
          </div>
        ) : null}
      </td>
      <td className="text-right text-muted">{formatAdp(spreadValue(player, metric))}</td>
    </tr>
  )
})


export default function AdpPage() {
  const [metric, setMetric] = usePersistedState<AdpMetric>('draft.adp.metric', DEFAULT_DRAFT_METRIC)
  // Last successful response, kept so a refetch or a failed request leaves the table on
  // screen instead of blanking it.
  const [lastGood, setLastGood] = useState<AdpResponse | undefined>(undefined)
  const [providers, setProviders] = useState<ProviderMeta[] | undefined>(undefined)
  const { sites: visibleSites, available, toggle: toggleSite, sitesParam, rankSitesParam, weights } =
    useBlendSites(metric, providers)
  const [sortBy, setSortBy] = usePersistedState<SortKey>('draft.adp.sortBy', 'blend')
  const [sortDir, setSortDir] = usePersistedState<'asc' | 'desc'>('draft.adp.sortDir', 'asc')
  const [pageSize, setPageSize] = usePersistedState<PageSize>('draft.adp.pageSize', 50)
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [posFilter, setPosFilter] = useState<string[]>([])
  const [teamFilter, setTeamFilter] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const debouncedSearch = useDebounce(search, 200)
  const listRef = useRef<HTMLDivElement>(null)
  const isBelowLg = useIsBelowLg()
  const posKey = posFilter.join(',')
  const resolvedPageSize: PageSize = resolvePageSize(pageSize)

  const sitesKey = metric === 'adp' ? sitesParam : rankSitesParam

  // A sort column can vanish under the current view: sorting by Fantrax and switching to
  // Rankings leaves every row's sort value null, which silently degrades to a name sort on
  // a column that is not even rendered. Fall back to Blend instead.
  if (isAdpSite(sortBy) && !available.includes(sortBy)) setSortBy('blend')

  // Any change to what is listed, or how, starts back on page 1.
  const listingKey = JSON.stringify([debouncedSearch, teamFilter, posKey, sortBy, sortDir, resolvedPageSize, sitesKey, metric])
  const [pagedListingKey, setPagedListingKey] = useState(listingKey)
  if (listingKey !== pagedListingKey) {
    setPagedListingKey(listingKey)
    setPage(1)
  }

  const queryArgs = useMemo(
    () => ({
      page,
      page_size: resolvedPageSize,
      sort: sortBy,
      sort_dir: sortDir,
      q: debouncedSearch.trim() || undefined,
      team: teamFilter || undefined,
      pos: posFilter.length ? posFilter.join(',') : undefined,
      sites: sitesParam,
      rank_sites: rankSitesParam,
      metric,
      include_stats: false,
    }),
    [
      page,
      resolvedPageSize,
      sortBy,
      sortDir,
      debouncedSearch,
      teamFilter,
      posFilter,
      sitesParam,
      rankSitesParam,
      metric,
    ],
  )
  const { data, isLoading, isFetching, error } = useGetAdpQuery(queryArgs)
  const [fetchAll] = useLazyGetAdpQuery()
  if (data?.providers?.length && data.providers !== providers) setProviders(data.providers)
  if (data && data !== lastGood) setLastGood(data)
  const view = data ?? lastGood

  const players = view?.players ?? []
  const teams = view?.teams ?? []
  const totalCount = view?.total ?? 0
  const totalPages = Math.max(1, view?.total_pages ?? 1)
  const safePage = view?.page ?? page
  const offset = view?.offset ?? 0
  const from = totalCount === 0 ? 0 : offset + 1
  const to = offset + players.length
  // The server clamps the page when the result set shrinks (fewer players on the Rankings
  // view, a site unchecked). Adopt that clamp, or `page` stays above it and Prev steps a
  // page number nothing is rendering. Only while settled and only downward: mid-fetch the
  // hook still reports the previous page, and reacting to that would undo the user's click.
  if (data && !isFetching && safePage < page) setPage(safePage)
  const goToPage = (next: number) => {
    setPage(Math.min(Math.max(1, next), totalPages))
    listRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const handleSort = (col: SortKey) => {
    if (sortBy === col) setSortDir(sortDir === 'asc' ? 'desc' : 'asc')
    else {
      setSortBy(col)
      setSortDir('asc')
    }
  }
  const openPlayer = useCallback((id: string) => {
    setSelectedId(id)
  }, [])

  const togglePos = (pos: string) => {
    setPosFilter((prev) => (prev.includes(pos) ? prev.filter((p) => p !== pos) : [...prev, pos]))
  }

  const exportCsv = async () => {
    setExporting(true)
    try {
      const result = await fetchAll({
        page: 1,
        page_size: 2000,
        sort: sortBy,
        sort_dir: sortDir,
        q: debouncedSearch.trim() || undefined,
        team: teamFilter || undefined,
        pos: posFilter.length ? posFilter.join(',') : undefined,
        sites: sitesParam,
        rank_sites: rankSitesParam,
        metric,
        include_stats: false,
      }).unwrap()
      downloadCsv('pre-draft-rankings.csv', toCsv(rankingsExportRows(result.players)))
    } finally {
      setExporting(false)
    }
  }

  const selectedPlayer = selectedId ? players.find((p) => p.id === selectedId) : undefined
  if (selectedId && !selectedPlayer) setSelectedId(null)

  const sortOptions: SortKey[] = ['blend', 'spread', ...visibleSites]
  if ((sortBy === 'name' || sortBy === 'team') && !sortOptions.includes(sortBy)) {
    sortOptions.push(sortBy)
  }

  if (isLoading && !view) return <LoadingSpinner />
  if (error && !view) return <ErrorMessage message={getErrorMessage(error, 'Failed to load ADP')} />

  const listPager = (className = '') => (
    <PaginationBar
      page={safePage}
      totalPages={totalPages}
      total={totalCount}
      pageSize={resolvedPageSize}
      from={from}
      to={to}
      onPage={goToPage}
      onPageSize={setPageSize}
      className={className}
    />
  )

  return (
    <div className="max-w-screen-2xl mx-auto px-4 sm:px-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2 sm:gap-3 mb-4">
        <div>
          <Heading as="h1" size="page" className="text-ink-2">
            {metric === 'adp' ? 'Fantasy Basketball ADP' : 'Fantasy Basketball Rankings'}
          </Heading>
          <p className="hidden sm:block text-sm text-muted mt-1">
            {metric === 'adp'
              ? 'Average draft position from the sites below (fetched live), plus a Blend of the checked sites that list the player. Unchecking a site hides its column and recalculates Blend from the rest.'
              : 'Each site’s own published ranking, plus a Blend of the checked sites that rank the player. Rankings are a different scale from ADP, so the two Blends are computed separately and never mixed.'}
          </p>
          <p className="sm:hidden text-sm text-muted mt-1">
            Tap a player for every site. Green is higher than Blend.
          </p>
          <p className="hidden sm:block text-sm text-muted mt-2">
            Site colors compare that site to Blend.{' '}
            <span className="text-good font-medium">Green</span> means the site is
            higher on the player than Blend;{' '}
            <span className="text-bad font-medium">red</span> means lower. Stronger color
            is a bigger gap (4+ places).
          </p>
          {view?.updated_at ? (
            <p className="text-xs text-faint mt-1">Updated {formatUpdatedAt(view.updated_at)}</p>
          ) : null}
        </div>
        <div className="flex flex-col items-start sm:items-end gap-1">
          <Link to="/draft/board" className="text-sm text-link-strong hover:underline whitespace-nowrap">
            Open draft board
          </Link>
          <Link
            to="/draft/rankings"
            className="text-sm text-link-strong hover:underline whitespace-nowrap"
          >
            Open pre-draft rankings
          </Link>
        </div>
      </div>

      <Card look="raised" className="p-3 sm:p-4 mb-4 space-y-3">
        <div className="flex flex-col gap-2 lg:flex-row lg:flex-wrap lg:items-center">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted">Sites</span>
            {available.map((site) => (
              <label key={site} className="inline-flex items-center gap-1.5 text-sm cursor-pointer py-1 lg:py-0">
                <Checkbox
                  checked={visibleSites.includes(site)}
                  onChange={() => toggleSite(site)}
                />
                {SITE_LABEL[site]}
              </label>
            ))}
            <span
              className="hidden lg:inline text-xs text-faint"
              title={`${BLEND_LABEL[metric]} averages the checked sites that list this player.`}
            >
              {weights.enabled ? 'Blend is weighted' : 'Blend uses checked sites'}
            </span>
          </div>
          <div className="flex items-center gap-2 lg:ml-auto">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted">View</span>
            <div className="inline-flex flex-1 lg:flex-none rounded-md border border-line-strong overflow-hidden">
              {(['adp', 'rank'] as AdpMetric[]).map((key) => (
                <Toggle
                  on={metric === key}
                  key={key}
                  onClick={() => setMetric(key)}
                  className="flex-1 lg:flex-none min-h-11 lg:min-h-0 px-3 py-2 lg:py-1 text-sm lg:text-xs font-semibold"
                >
                  {key === 'adp' ? 'ADP' : 'Rankings'}
                </Toggle>
              ))}
            </div>
          </div>
        </div>
        <BlendWeightsPanel sites={visibleSites} weights={weights} />
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2">
          <TextInput
aria-label="Search player"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search player…"
            className="px-3 py-2 text-base sm:py-1.5 sm:text-sm w-full sm:w-48"
          />
          <div className="flex flex-wrap items-center gap-2">
            <Select
              aria-label="NBA team"
              value={teamFilter}
              onChange={(e) => setTeamFilter(e.target.value)}
              className="py-2 text-base sm:py-1.5 sm:text-sm"
            >
              <option value="">All teams</option>
              {teams.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </Select>
            {POSITIONS.map((pos) => (
              <Toggle
                on={posFilter.includes(pos)}
                look="outline"
                key={pos}
                onClick={() => togglePos(pos)}
                className="py-1.5 min-w-[2.5rem] sm:py-1"
              >
                {pos}
              </Toggle>
            ))}
          </div>
          <div className="lg:hidden flex flex-wrap items-center gap-2 w-full">
            <label className="inline-flex items-center gap-1.5 min-w-0 text-xs font-semibold uppercase tracking-wide text-muted">
              Sort
              <Select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortKey)}
                className="py-2 text-base font-normal normal-case tracking-normal"
              >
                {sortOptions.map((key) => (
                  <option key={key} value={key}>
                    {SORT_LABEL[key]}
                  </option>
                ))}
              </Select>
            </label>
            <Button
              size="touch"
              onClick={() => setSortDir(sortDir === 'asc' ? 'desc' : 'asc')}
              aria-label={sortDir === 'asc' ? 'Sort descending' : 'Sort ascending'}
            >
              {sortDir === 'asc' ? '↑ Low first' : '↓ High first'}
            </Button>
          </div>
          <Button variant="primary"
            onClick={() => void exportCsv()}
            disabled={exporting}
            size="md" className="sm:text-xs py-2.5 sm:py-1.5 px-3 w-full sm:w-auto sm:ml-auto"
          >
            {exporting ? 'Exporting…' : 'Export CSV'}
          </Button>
        </div>
      </Card>

      <div ref={listRef} className={isFetching ? 'opacity-70' : undefined}>
        {isBelowLg ? (
        <Card look="raised" className="overflow-x-hidden">
          {players.length > 0 ? listPager('border-b border-line') : null}
          <div className="flex items-center gap-1.5 px-3 py-2 bg-sunken border-b border-line text-2xs font-medium uppercase tracking-wider text-muted">
            <button
              type="button"
              aria-label="Reverse the order"
              className="w-8 shrink-0 text-right"
              title={sortDir === 'asc' ? 'Reverse current sort' : 'Restore current sort'}
              onClick={() => setSortDir(sortDir === 'asc' ? 'desc' : 'asc')}
            >
              #{sortDir === 'asc' ? ' ↑' : ' ↓'}
            </button>
            <div className="min-w-0 flex-1">Player</div>
          </div>
          {players.map((p, i) => (
            <AdpMobileCard
              key={p.id}
              player={p}
              metric={metric}
              sites={visibleSites}
              listRank={offset + i + 1}
              onOpen={openPlayer}
            />
          ))}
          {players.length === 0 ? (
            <p className="text-center text-sm text-muted py-8">No players match these filters.</p>
          ) : (
            listPager('border-t border-line')
          )}
        </Card>
        ) : (
        <Card look="raised" className="overflow-hidden">
          {/* Changing page scrolls the list top into view, so the pager has to exist up here
              too -- otherwise every click leaves the controls off-screen below the fold. */}
          {listPager('border-b border-line')}
          <Table aria-label={metric === 'adp' ? 'Players by draft position' : 'Player rankings'} size="xl" tall>
          <thead>
            <tr>
              <th
                scope="col"
                className="text-right w-12 cursor-pointer select-none whitespace-nowrap"
                title={sortDir === 'asc' ? 'Reverse current sort' : 'Restore current sort'}
                onClick={() => setSortDir(sortDir === 'asc' ? 'desc' : 'asc')}
              >
                <button type="button" aria-label="Reverse the order" className="ui-sort-text">
                  #{sortDir === 'asc' ? <span className="ml-1">↑</span> : <span className="ml-1">↓</span>}
                </button>
              </th>
              <th scope="col" className="sticky left-0 z-10 bg-sunken">Player</th>
              {visibleSites.map((site) => (
                <SortHeader
                  key={site}
                  active={sortBy === site}
                  dir={sortDir}
                  onSort={() => handleSort(site)}
                  align="right"
                  mark={ARROWS}
                  title={`${SITE_LABEL[site]} ${metric === 'adp' ? 'ADP' : 'ranking'}`}
                  className="whitespace-nowrap"
                >
                  {SITE_LABEL[site]}
                </SortHeader>
              ))}
              <SortHeader
                active={sortBy === 'blend'}
                dir={sortDir}
                onSort={() => handleSort('blend')}
                align="right"
                mark={ARROWS}
                title={`Average ${metric === 'adp' ? 'ADP' : 'ranking'} across the checked sites that list this player`}
                className="whitespace-nowrap"
              >
                Blend
              </SortHeader>
              <SortHeader
                active={sortBy === 'spread'}
                dir={sortDir}
                onSort={() => handleSort('spread')}
                align="right"
                mark={ARROWS}
                title={`Highest checked-site ${metric === 'adp' ? 'ADP' : 'ranking'} minus lowest`}
                className="whitespace-nowrap"
              >
                Spread
              </SortHeader>
            </tr>
          </thead>
          <tbody>
            {players.map((p, i) => (
              <AdpTableRow
                key={p.id}
                player={p}
                metric={metric}
                sites={visibleSites}
                listRank={offset + i + 1}
              />
            ))}
          </tbody>
        </Table>
          {players.length === 0 ? (
            <p className="text-center text-sm text-muted py-8">No players match these filters.</p>
          ) : (
            listPager('border-t border-line')
          )}
        </Card>
        )}
      </div>

      {isBelowLg && selectedPlayer ? (
        <AdpPlayerSheet
          player={selectedPlayer}
          metric={metric}
          sites={visibleSites}
          onClose={() => setSelectedId(null)}
        />
      ) : null}
    </div>
  )
}
