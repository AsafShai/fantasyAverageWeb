import { Fragment, type Dispatch, type SetStateAction } from 'react'
import { rosterPositionCounts, teamLabel, groupedMoveDestinations, type MockSession } from '../../../utils/mockDraft'
import { Select, Table, Toggle, Button, Dialog, Heading } from '../../../ui'
import { POSITIONS } from './roomShared'
import { POSITION_PILL_CLASS } from '../../../components/draft/positionColors'
import PositionPills from '../../../components/draft/PositionPills'

/** One team in the mock draft room, with the slot moves of your own. */

function PencilIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-3.5 h-3.5" aria-hidden>
      <path d="M2.695 14.763c.083-.31.21-.6.378-.859l8.368-12.18a1.75 1.75 0 012.526-.391l1.698 1.312a1.75 1.75 0 01.391 2.526l-8.368 12.18a2.75 2.75 0 01-1.247.86l-3.206.98a.75.75 0 01-.94-.94l.98-3.206z" />
    </svg>
  )
}

export function RosterPanel({
  session,
  viewTeam,
  setViewTeam,
  moveFrom,
  setMoveFrom,
  onMoveRoster,
  largeHit,
  sheetMoves,
}: {
  session: MockSession
  viewTeam: number
  setViewTeam: (team: number) => void
  moveFrom: number | null
  setMoveFrom: Dispatch<SetStateAction<number | null>>
  onMoveRoster: (from: number, to: number) => void
  largeHit: boolean
  sheetMoves: boolean
}) {
  const roster = session.rosters[viewTeam] ?? []
  const filled = roster.filter((s) => s.player).length
  const posCounts = rosterPositionCounts(roster)
  const canEditRoster = viewTeam === session.userTeam
  return (
    <>
      <div className="px-3 py-2 border-b border-line">
        <label className="text-3xs uppercase tracking-wide text-muted font-semibold">Roster</label>
        <Select
          aria-label="Roster of"
          value={viewTeam}
          onChange={(e) => setViewTeam(Number(e.target.value))}
          className={`text-base mt-1 w-full ${largeHit ? 'text-base min-h-11' : 'text-sm'}`}
        >
          {Array.from({ length: session.teams }, (_, i) => i + 1).map((team) => (
            <option key={team} value={team}>
              {teamLabel(team, session.userTeam)}
            </option>
          ))}
        </Select>
      </div>
      <div className="px-3 py-2 border-b border-line">
        <div className="text-3xs uppercase tracking-wide text-muted font-semibold">Position count</div>
        <div className="mt-1 flex flex-wrap gap-1">
          {POSITIONS.map((pos) => {
            const count = posCounts[pos] ?? 0
            return (
              <span
                key={pos}
                title={`${count} player${count === 1 ? '' : 's'} eligible at ${pos}`}
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-3xs font-bold leading-none whitespace-nowrap ${
                  count
                    ? POSITION_PILL_CLASS[pos]
                    : 'bg-sunken-2 text-faint'
                }`}
              >
                {pos}
                <span className="tabular-nums">{count}</span>
              </span>
            )
          })}
        </div>
      </div>
      <Table aria-label="Roster" size="own" head="own" box={false} className="w-full text-sm">
        <thead>
          <tr className="text-3xs uppercase text-faint">
            <th scope="col" className="text-left px-3 py-1 font-semibold">Slot</th>
            <th scope="col" className="text-left px-1 py-1 font-semibold">Player</th>
            <th scope="col" className="text-left px-2 py-1 font-semibold">Pos</th>
            <th scope="col" className="w-7 p-0"><span className="sr-only">Move</span></th>
          </tr>
        </thead>
        <tbody>
          {roster.map((row, i) => {
            const dests = canEditRoster ? groupedMoveDestinations(roster, i) : []
            const canMove = dests.length > 0
            const isEditing = moveFrom === i
            return (
              <Fragment key={`${row.slot}-${i}`}>
                <tr className={`border-t border-line-soft ${isEditing ? 'bg-tint-blue' : ''}`}>
                  <td className="px-3 py-1.5 font-semibold text-xs w-12">{row.slot}</td>
                  <td className="px-1 py-1.5 text-xs">
                    {row.player ? (
                      <span className="font-medium text-ink-2">{row.player.name}</span>
                    ) : (
                      <span className="text-faint">Empty</span>
                    )}
                  </td>
                  <td className="px-2 py-1.5 whitespace-nowrap">
                    {row.player ? (
                      <PositionPills positions={row.player.positions} nowrap />
                    ) : (
                      <span className="text-ghost">—</span>
                    )}
                  </td>
                  <td className={`pr-2 py-1.5 text-right ${largeHit ? 'w-12' : 'w-7'}`}>
                    {canMove && row.player ? (
                      <Toggle
                        on={isEditing}
                        look="tabs"
                        aria-label={`Move ${row.player.name}`}
                        aria-expanded={isEditing}
                        onClick={() => setMoveFrom((cur) => (cur === i ? null : i))}
                        className={`rounded inline-flex items-center justify-center ${largeHit ? 'min-h-11 min-w-11' : 'p-0.5'} ${isEditing ? '' : 'text-faint'}`}
                      >
                        <PencilIcon />
                      </Toggle>
                    ) : null}
                  </td>
                </tr>
                {!sheetMoves && isEditing && row.player ? (
                  <tr className="bg-tint-blue">
                    <td colSpan={4} className="px-3 pb-2.5 pt-0">
                      <div className="rounded-md border border-line-blue bg-surface px-2.5 py-2">
                        <div className="text-3xs font-semibold uppercase tracking-wide text-muted mb-1.5">
                          Move to
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {dests.map((dest) => (
                            <Button size="bare"
                              key={dest.slot}
                              onClick={() => {
                                onMoveRoster(i, dest.toIndex)
                                setMoveFrom(null)
                              }}
                              className="border-line bg-sunken px-2 py-1 text-2xs font-bold text-ink-2 hover:border-focus hover:bg-accent hover:text-white"
                            >
                              {dest.label}
                            </Button>
                          ))}
                        </div>
                      </div>
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            )
          })}
        </tbody>
      </Table>
      <div className="px-3 py-2 text-xs text-muted border-t border-line">
        {filled}/{session.rounds} players
      </div>
    </>
  )
}

export function RosterMoveSheet({
  playerName,
  dests,
  onMove,
  onClose,
}: {
  playerName: string
  dests: { toIndex: number; slot: string; label: string }[]
  onMove: (toIndex: number) => void
  onClose: () => void
}) {
  return (
    <Dialog onClose={onClose} labelledBy="roster-move-sheet-title" look="sheet" className="max-h-[70vh]">
      <div className="flex items-start justify-between gap-3">
        <div>
          <Heading size="base" id="roster-move-sheet-title">
            Move {playerName}
          </Heading>
          <p className="text-xs text-muted mt-0.5">Choose a destination slot</p>
        </div>
        <Button
          variant="ghost"
          size="bare"
          onClick={onClose}
          className="text-faint shrink-0 min-h-11 min-w-11 -mr-1"
          aria-label="Close"
        >
          ×
        </Button>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {dests.map((dest) => (
          <Button size="touch"
            key={dest.slot}
            onClick={() => onMove(dest.toIndex)}
            className="border-line bg-sunken px-4 font-bold text-ink-2"
          >
            {dest.label}
          </Button>
        ))}
      </div>
    </Dialog>
  )
}
