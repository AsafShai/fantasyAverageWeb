import { useMemo, useState, useId } from 'react'
import type { GameBoxScore } from '../../types/boxScore'
import { buildRotation, periodAt, clockLabel, type Side } from './rotation'
import { buildFouls } from './fouls'
import { readOpen, readFouls, usePhoneLayout, writeOpen, writeFouls } from './rotationCard/rotationSettings'
import { useIsDarkTheme } from '../../hooks/useIsDarkTheme'
import { palette } from './rotation.tones'
import { compare } from './rotationCard/rotationView'
import type { Shared } from './rotationCard/rotationText'
import { Button } from '../../ui'
import { PhoneBody } from './rotationCard/PhoneBody'
import { DesktopBody } from './rotationCard/DesktopBody'

// ── the card ──

/**
 * Collapsible "Rotation" card under a team's box: when each player was on the
 * floor, when each foul, technical and ejection happened, and how long any
 * players you pick shared the floor. Not rendered when the box has no usable
 * play-by-play.
 */
export default function RotationCard({ game, side, mineIds }: { game: GameBoxScore; side: Side; mineIds?: ReadonlySet<string> }) {
  const rotation = useMemo(() => buildRotation(game), [game])
  const allFouls = useMemo(() => buildFouls(game), [game])
  const [open, setOpen] = useState(readOpen)
  const [showFouls, setShowFoulsState] = useState(readFouls)
  const [picks, setPickMap] = useState<Record<Side, string[]>>({ away: [], home: [] })
  // A live game opens on the period being played.
  const [zoom, setZoom] = useState(() => (rotation?.live && rotation.now != null ? periodAt(rotation.now, true) : 0))
  const phone = usePhoneLayout()
  const dark = useIsDarkTheme()
  const bodyId = useId()
  const team = game[side]
  const colors = useMemo(() => palette(team.color, dark), [team.color, dark])
  const rot = rotation?.[side]
  const sidePicks = picks[side]
  const cmp = useMemo(() => (rot ? compare(rot, sidePicks) : { picked: [], shared: [], sharedSeconds: 0 }), [rot, sidePicks])

  if (!rotation || !rot || rot.players.length === 0) return null

  const toggle = () => {
    const next = !open
    setOpen(next)
    writeOpen(next)
  }
  const fouls = allFouls?.[side] ?? null
  const shared: Shared = {
    rotation,
    team,
    rot,
    side,
    colors,
    picks: sidePicks,
    setPicks: next => setPickMap(current => ({ ...current, [side]: next })),
    cmp,
    mineIds,
    dark,
    fouls,
    showFouls,
    setShowFouls: on => {
      setShowFoulsState(on)
      writeFouls(on)
    },
  }
  const onCourt = rot.players.filter(player => player.player.on_court).length
  const sub = phone
    ? rotation.live && rotation.now != null
      ? `${team.abbreviation} through ${clockLabel(rotation.now)} · ${onCourt} on the court`
      : `${team.abbreviation} stints${fouls ? ' and fouls' : ''} · tap players to compare`
    : `When each ${team.abbreviation} player was on the floor${fouls ? ', and when each foul, technical and ejection happened' : ''}. Pick players to see the minutes they shared.`

  return (
    <div className={`mt-4 border border-line ${phone ? 'rounded-xl' : 'overflow-hidden rounded-lg'}`} data-testid="rotation-card">
      <Button variant="ghost" size="bare"
        onClick={toggle}
        aria-expanded={open}
        aria-controls={bodyId}
        className={`flex min-h-14 w-full items-center text-left hover:bg-sunken-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus ${phone ? 'gap-2.5 rounded-xl px-3 py-2.5' : 'gap-3 px-4 py-2.5'} bg-sunken`}
      >
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-muted transition-transform duration-150" style={open ? { transform: 'rotate(90deg)' } : undefined}>
          <path d="M6 3l5 5-5 5" />
        </svg>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className={`${phone ? 'text-[15px]' : 'text-sm'} font-semibold text-ink`}>Rotation</span>
          <span className={`${phone ? 'text-xs' : 'text-2xs'} text-muted`}>{sub}</span>
        </span>
        <span className={`${phone ? 'text-compact' : 'text-xs'} font-semibold text-alt-ink`}>{open ? 'Hide' : 'Show'}</span>
      </Button>
      {open && (
        <div id={bodyId} className={`border-t border-line bg-surface ${phone ? 'rounded-b-xl px-2 pb-3.5 pt-3' : 'px-4 pb-4 pt-3'}`}>
          {phone ? <PhoneBody shared={shared} zoom={zoom} setZoom={setZoom} /> : <DesktopBody shared={shared} />}
        </div>
      )}
    </div>
  )
}
