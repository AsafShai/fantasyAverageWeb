import PlayerIdentityCell from './PlayerIdentityCell'
import {
  SITE_LABEL,
  adpDeltaClass,
  blendValue,
  formatAdp,
  siteValue,
  spreadValue,
  type AdpSiteKey,
} from '../../utils/adp'
import type { AdpMetric, AdpPlayer } from '../../types/api'
import { Heading, Dialog, StatTile, CloseIcon, Button } from '../../ui'

export default function AdpPlayerSheet({
  player,
  metric,
  sites,
  onClose,
}: {
  player: AdpPlayer
  metric: AdpMetric
  sites: AdpSiteKey[]
  onClose: () => void
}) {
  const blend = blendValue(player, metric)
  const blendRank = metric === 'adp' ? player.blend_rank : player.ranking_blend_rank

  return (
    <Dialog onClose={onClose} labelledBy="adp-player-sheet-title" look="sheet">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 id="adp-player-sheet-title" className="sr-only">
            {player.name}
          </h2>
          <PlayerIdentityCell
            name={player.name}
            playerId={player.espn_id}
            photoUrl={player.photo_url}
            teamAbbr={player.team_abbr}
            positions={player.positions}
            wrapName
            photoSize="full"
          />
        </div>
        <div className="text-right shrink-0">
          <div className="text-3xs font-semibold uppercase tracking-wide text-faint">#</div>
          <div className="text-2xl font-bold tabular-nums text-ink">
            {blendRank ?? '—'}
          </div>
        </div>
        <Button
          variant="ghost"
          size="bare"
          onClick={onClose}
          className="text-faint shrink-0 -mr-1 p-2"
          aria-label="Close"
        >
          <CloseIcon />
        </Button>
      </div>

      <section className="mt-4">
        <Heading as="h3" size="label" className="mb-2">
          {metric === 'adp' ? 'ADP' : 'Rankings'}
        </Heading>
        <div className="grid grid-cols-2 gap-2">
          <StatTile label="Blend" value={formatAdp(blend)} sub={blendRank != null ? `#${blendRank}` : null} />
          <StatTile label="Spread" value={formatAdp(spreadValue(player, metric))} />
          {sites.map((site) => {
            const value = siteValue(player, site, metric)
            return (
              <StatTile
                key={site}
                label={SITE_LABEL[site]}
                value={formatAdp(value)}
                sub={metric === 'adp' && player[site].rank != null ? `#${player[site].rank}` : null}
                className={adpDeltaClass(value, blend)}
              />
            )
          })}
        </div>
      </section>

      <p className="mt-3 text-xs text-muted">
        Site colors compare that site to Blend.{' '}
        <span className="text-good font-medium">Green</span> is higher than Blend;{' '}
        <span className="text-bad font-medium">red</span> is lower. Stronger color is a
        bigger gap (4+ places).
      </p>
    </Dialog>
  )
}
