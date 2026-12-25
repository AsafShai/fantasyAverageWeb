import { draftTeamColor, type DraftBoardPick } from '../../../utils/adp'
import type { AdpPlayer } from '../../../types/api'
import { teamLabel } from '../../../utils/mockDraft'
import PlayerIdentityCell from '../../../components/draft/PlayerIdentityCell'
import { playerPhotoUrl } from './roomShared'

/** The board of the mock draft room, by round or by team. */

export type BoardShowBy = 'round' | 'team'

function BoardCard({ entry, userTeam }: { entry: DraftBoardPick<AdpPlayer>; userTeam: number }) {
  const { player: p, pick, team, round, pickInRound } = entry
  return (
    <div className={`rounded-md border p-2 ${draftTeamColor(team - 1)}`}>
      <div className="text-3xs text-ink-4 mb-1 leading-tight">
        {teamLabel(team, userTeam)} · #{pick}
        <div>
          Round {round}, pick {pickInRound}
        </div>
      </div>
      <PlayerIdentityCell
        link={false}
        name={p.name}
        playerId={p.espn_id}
        photoUrl={playerPhotoUrl(p)}
        teamAbbr={p.team_abbr}
        positions={p.positions}
        wrapName
      />
    </div>
  )
}

export function DraftBoardGrid({
  showBy,
  boardTeams,
  boardRounds,
  userTeam,
}: {
  showBy: BoardShowBy
  boardTeams: { team: number; picks: DraftBoardPick<AdpPlayer>[] }[]
  boardRounds: DraftBoardPick<AdpPlayer>[][]
  userTeam: number
}) {
  if (boardTeams.every((group) => group.picks.length === 0)) {
    return <p className="px-4 py-6 text-sm text-faint">No picks yet.</p>
  }
  return (
    <div className="p-3 space-y-4 max-h-[70vh] overflow-auto">
      {showBy === 'team'
        ? boardTeams.map((group) => (
            <div key={group.team}>
              <div
                className={`px-3 py-1.5 text-xs font-semibold uppercase tracking-wide rounded-t-md ${draftTeamColor(group.team - 1)}`}
              >
                {teamLabel(group.team, userTeam)}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 p-2 border border-t-0 border-line rounded-b-md">
                {group.picks.map((entry) => (
                  <BoardCard key={`${entry.pick}-${entry.player.id}`} entry={entry} userTeam={userTeam} />
                ))}
              </div>
            </div>
          ))
        : boardRounds.map((round, i) => (
            <div key={i}>
              <div className="px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted">Round {i + 1}</div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                {round.map((entry) => (
                  <BoardCard key={`${entry.pick}-${entry.player.id}`} entry={entry} userTeam={userTeam} />
                ))}
              </div>
            </div>
          ))}
    </div>
  )
}
