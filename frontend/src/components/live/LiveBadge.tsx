import { useId, useRef, useState } from 'react'
import { Link } from 'react-router'
import EspnUpdatedNote from '../EspnUpdatedNote'
import NoSpoilersSwitch from '../boxScores/NoSpoilersSwitch'
import { usePersistedState } from '../../hooks/usePersistedState'
import { useTonightGames } from '../../hooks/useTonightGames'
import { formatEspnUpdated } from '../../utils/espnUpdated'
import { liveBadgeText, liveMoment } from '../../utils/live'
import type { LiveBlock } from '../../types/api'
import { Button, useEscape } from '../../ui'

interface LiveBadgeProps {
  live?: LiveBlock | null
  /** Shown instead of the badge when nothing is live (before tip-off, ESPN official). */
  espnUpdatedAt?: string | null
  /** Which side of the badge the sheet opens toward. */
  align?: 'left' | 'right'
  /** 'finished': say finished games are counted instead of the update time (heatmap). */
  liveDetail?: 'finished'
  className?: string
}

/**
 * The live badge. While tonight's games are counted (or all final and ESPN not
 * yet official) it replaces the "ESPN updated" note and opens tonight's games on
 * tap. Otherwise it renders that note, exactly as before.
 */
const LiveBadge = ({ live, espnUpdatedAt, align = 'right', liveDetail, className = '' }: LiveBadgeProps) => {
  const moment = liveMoment(live)
  const [open, setOpen] = useState(false)
  // Shared with Box Scores and the Daily roster, so the choice is remembered.
  const [noSpoilers, setNoSpoilers] = usePersistedState('boxScores.noSpoilers', false)
  const panelId = useId()
  const button = useRef<HTMLButtonElement>(null)
  useEscape(open, () => { setOpen(false); button.current?.focus() })
  const { games, isLoading } = useTonightGames(open && moment !== null, noSpoilers, live?.slate_date)

  if (!live || !moment) return <EspnUpdatedNote updatedAt={espnUpdatedAt} className={className} />

  const isLive = moment === 'live'
  const official = live.official_updated_at ? formatEspnUpdated(live.official_updated_at) : null
  const asOf = live.as_of ? new Date(live.as_of).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : null

  return (
    <span className={`relative inline-flex ${className}`}>
      <Button ref={button} variant="plain" size="bare"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        className={`inline-flex min-h-7 items-center gap-2 rounded-full border px-2.5 py-0.5 text-xs ${
          isLive
            ? 'border-line-emerald-strong bg-tint-emerald text-on-chip-emerald'
            : 'border-line-amber-strong bg-tint-amber text-on-chip-amber'
        }`}
      >
        <span
          aria-hidden="true"
          className={`h-2 w-2 rounded-full ${isLive ? 'animate-pulse bg-good' : 'bg-caution'}`}
        />
        <span className="font-bold">{isLive ? 'LIVE' : 'FINAL'}</span>
        <span>{liveBadgeText(live, false, liveDetail)}{isLive && asOf && !liveDetail ? ` · updated ${asOf}` : ''}</span>
        <span aria-hidden="true">▾</span>
      </Button>
      {open && (
        <div
          id={panelId}
          role="group"
          aria-label="Tonight's games"
          className={`absolute top-8 z-50 flex w-72 flex-col gap-2 rounded-lg border border-line bg-surface p-3.5 text-left text-ink shadow-xl ${align === 'right' ? 'right-0' : 'left-0'}`}
        >
          <div aria-hidden="true" className="text-2xs font-semibold uppercase tracking-wide text-muted">Tonight's games</div>
          <NoSpoilersSwitch on={noSpoilers} onChange={setNoSpoilers} />
          {isLoading && <div className="text-xs text-muted">Loading…</div>}
          {games.map(g => (
            <Link
              key={g.id}
              to={g.href}
              onClick={() => setOpen(false)}
              className="-mx-1.5 flex items-center justify-between gap-2 rounded px-1.5 py-0.5 text-sm hover:bg-sunken-2"
            >
              <span className="font-medium">{g.name}</span>
              <span className="flex items-center gap-1.5">
                {g.score && <span className="font-semibold tabular-nums">{g.score}</span>}
                <span className={g.status === 'live' ? 'font-semibold text-good-strong' : 'text-muted'}>{g.label}</span>
                <span aria-hidden="true" className="text-faint">›</span>
              </span>
            </Link>
          ))}
          <div className="border-t border-line pt-2 text-xs text-muted">
            {official ? `ESPN official standings: ${official}. ` : ''}Tonight is added on top until ESPN updates.
          </div>
        </div>
      )}
    </span>
  )
}

export default LiveBadge
