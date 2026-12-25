import { useShareWeights } from '../../hooks/useShareWeights'
import { reweighLines } from './slateValues'
import { useId, useState } from 'react'
import PlayerNameLink from '../PlayerNameLink'
import { PlayerHeadshot } from '../PlayerHeadshot'
import { nbaTeamLogoUrl } from '../../utils/nbaImages'
import { ShareCardButton } from '../share/ShareCardButton'
import { LinesOfTheNightShareCard } from '../share/LinesOfTheNightShareCard'
import { FantasyTeamTag, LiveMark, OnCourtMark, ZValue } from './panel/playerMarks'
import { PlayerStatGrid } from './BoxScoreStats'
import { ZScoreButton, type ZScoreSource } from './ZScoreBreakdown'
import type { SlatePlayerValue } from '../../types/boxScore'
import SlatePanelHeader from './SlatePanelHeader'
import { tabKeys, tabProps, tabPanelProps } from '../../ui'

const TOP = 5
const TABS = ['lines', 'fa'] as const

type NightTab = 'lines' | 'fa'

function tabHint(id: NightTab, inProgress: boolean): string {
  if (id === 'fa') {
    return inProgress
      ? 'Top 5 unrostered so far, by z-score'
      : 'Top 5 unrostered in the league, by z-score'
  }
  return inProgress
    ? 'Top 5 by z-score across games played so far'
    : 'Top 5 by z-score across every game on the slate'
}

/**
 * The five best lines so far tonight, by z-score against every other line
 * that has started, plus the five best free agents. Starts closed.
 * `players` is the full slate, highest z-score first.
 */
export default function LinesOfTheNight({
  players,
  spoilerGuard,
  inProgress = false,
  dateLabel,
  games,
  zSource,
}: {
  players: SlatePlayerValue[]
  spoilerGuard: boolean
  /** A game is still scheduled or live, so the ranking is the night so far. */
  inProgress?: boolean
  dateLabel: string
  games: number
  /** Its weights are the ones behind `players`' Z. */
  zSource?: ZScoreSource
}) {
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<NightTab>('lines')
  const id = useId()
  const contentId = `${id}-leaders`
  const topOf = (list: SlatePlayerValue[]) => (tab === 'lines' ? list : list.filter(player => player.fantasy_team == null)).slice(0, TOP)
  const shown = topOf(players)
  const shareWeights = useShareWeights(zSource?.weights)
  const shared = shareWeights.weights === zSource?.weights ? shown : topOf(reweighLines(players, shareWeights.weights))
  const hint = tabHint(tab, inProgress)
  const label = tab === 'fa' ? 'FA of the night' : 'Lines of the night'

  return (
    <section className="bxs-surface bxs-panel" aria-label="Night leaders">
      <SlatePanelHeader
        title="Lines of the night"
        icon="rank"
        description={inProgress ? 'Top performances and free agents so far' : 'Top 5 performances and free agents'}
        open={open}
        onToggle={() => setOpen(current => !current)}
        contentId={contentId}
        spoiler={spoilerGuard}
        action={open && shown.length > 0 && (
          <ShareCardButton
            title={label}
            contentKey={tab}
            weights={shareWeights}
            renderCard={({ dark }) => (
              <LinesOfTheNightShareCard
                dark={dark}
                dateLabel={dateLabel}
                games={games}
                players={shared}
                title={label}
                weights={shareWeights.weights}
              />
            )}
          />
        )}
      />
      <div id={contentId} hidden={!open}>
        {open && (
          <>
            <div className="bxs-leaders-toolbar">
              <div role="tablist" onKeyDown={tabKeys} aria-label="Night rankings" className="bxs-segmented">
                {TABS.map(item => (
                  <button
                    key={item}
                    type="button"
                    {...tabProps(id, item, item === tab)}
                    onClick={() => setTab(item)}
                  >
                    {item === 'fa' ? 'FA of the night' : 'Lines of the night'}
                  </button>
                ))}
              </div>
              <p className="bxs-meta">{hint}</p>
            </div>
            <div {...tabPanelProps(id, tab)}>
              {shown.length > 0 ? (
                <ol className="bxs-leaders" role="list">
                  {shown.map((player, index) => (
                    <RankedLine
                      key={`${player.game_id}-${player.player_id}`}
                      player={player}
                      rank={index + 1}
                      zSource={zSource}
                    />
                  ))}
                </ol>
              ) : (
                <p className="bxs-empty">{tab === 'fa' ? 'No unrostered players on this slate.' : 'No qualifying lines yet.'}</p>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  )
}

function RankedLine({ player, rank, zSource }: {
  player: SlatePlayerValue
  rank: number
  zSource?: ZScoreSource
}) {
  const live = player.game_status === 'live'
  return (
    <li className="bxs-leader">
      <span className="bxs-rank" data-first={rank === 1 || undefined}>
        <span className="sr-only">Rank </span>{rank}
      </span>
      <div className="bxs-identity">
        <PlayerHeadshot
          playerId={player.player_id}
          size={36}
          loading="eager"
          teamLogo={player.team_abbr ? nbaTeamLogoUrl(player.team_abbr, 64) : player.team_logo || undefined}
        />
        <div className="bxs-player-copy">
          <PlayerNameLink name={player.name} playerId={player.player_id} className="bxs-player-name" />
          <div className="bxs-player-tags">
            <span className="bxs-meta">{player.team_abbr} {player.is_home ? 'vs' : '@'} {player.opponent_abbr}</span>
            <span className="bxs-meta bxs-leader-minutes">{player.min || '—'} min</span>
            {live && <LiveMark />}
            {live && player.on_court && <OnCourtMark />}
            <FantasyTeamTag value={player} full />
          </div>
        </div>
        <div className="bxs-z">
          <span className="bxs-z-label">Z-score</span>
          <div className="bxs-z-value">
            {zSource ? (
              <ZScoreButton z={player.z} name={player.name} playerId={player.player_id} live={live} stats={player.stats} source={zSource} />
            ) : <ZValue z={player.z} />}
          </div>
        </div>
      </div>
      <div className="bxs-leader-stats">
        <PlayerStatGrid line={player} scoredLine={player} />
      </div>
    </li>
  )
}
