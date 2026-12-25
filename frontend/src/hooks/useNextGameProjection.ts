import { useEffect, useRef, useState } from 'react'
import { FF_PAST_SLATES } from '../config/featureFlags'
import { useGetPlayerNextGameProjectionQuery, usePredictProjectionMutation } from '../store/api/fantasyApi'
import type { PlayerNextGameProjection, ProjectionStats } from '../types/api'
import { whoIsOut, whoIsOutKey } from './useAdjustableProjection'

export interface NextGameProjection {
  data: PlayerNextGameProjection
  minutes: number
  defaultMinutes: number
  stats: ProjectionStats
  setMinutes: (minutes: number) => void
  /** Back to the default minutes and their line. */
  reset: () => void
}

/** Why the default minutes are what they are, when the injury report moved them. */
export function minutesNote(data: { counted_out?: boolean; out_teammates?: string[] | null }): string | null {
  if (data.counted_out) return 'Listed Out or Doubtful: taken as not playing.'
  const out = data.out_teammates ?? []
  return out.length > 0 ? `Minutes adjusted: ${out.join(', ')} out.` : null
}

/**
 * A player's next-game projection for the profile (desktop and phone) and the player sheet.
 * No line (unknown player, too little history, no game) means no block; the unscheduled
 * fallback is a debug view behind FF_PAST_SLATES. Changing minutes re-asks the model
 * (POST /projections/predict), debounced. `wholeMinutes` is for the phone's stepper: it counts
 * in whole minutes, and stepping back to the default shows the original line again.
 */
export function useNextGameProjection(
  playerId: string | null,
  { wholeMinutes }: { wholeMinutes: boolean },
): { loading: boolean; projection: NextGameProjection | null } {
  const { data, isLoading, isError } = useGetPlayerNextGameProjectionQuery(playerId ?? '', { skip: !playerId })
  const [predict] = usePredictProjectionMutation()
  const [minutes, setMinutesState] = useState(0)
  const [stats, setStats] = useState<ProjectionStats | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  // Keyed on stable primitives, not the response object: a background
  // refetch must not wipe adjusted minutes.
  const given = data?.default_minutes ?? 0
  const defaultMinutes = wholeMinutes ? Math.round(given) : given
  const slateKey = `${playerId}|${data?.opponent ?? null}|${defaultMinutes}|${whoIsOutKey(data)}`
  const [syncedKey, setSyncedKey] = useState<string | null>(null)
  if (slateKey !== syncedKey) {
    setSyncedKey(slateKey)
    setMinutesState(defaultMinutes)
    setStats(data?.stats ?? null)
  }
  useEffect(() => () => clearTimeout(timer.current), [slateKey])

  if (!playerId || isLoading) return { loading: !!playerId, projection: null }
  const hasLine = !!data?.opponent && data.status !== 'red' && !!data.stats
  if (isError || !data || !hasLine) return { loading: false, projection: null }
  if (!data.scheduled && !FF_PAST_SLATES) return { loading: false, projection: null }

  const reset = () => {
    clearTimeout(timer.current)
    setMinutesState(defaultMinutes)
    setStats(data.stats)
  }
  const setMinutes = (v: number) => {
    if (wholeMinutes && v === defaultMinutes) return reset()
    setMinutesState(v)
    clearTimeout(timer.current)
    timer.current = setTimeout(async () => {
      try {
        const res = await predict({
          player_name: data.player_name,
          opponent: data.opponent as string,
          is_home: data.is_home,
          minutes: v,
          ...whoIsOut(data.team, data),
        }).unwrap()
        setStats(res.stats)
      } catch {
        /* keep the last line on a transient predict error */
      }
    }, 350)
  }

  return {
    loading: false,
    projection: { data, minutes, defaultMinutes, stats: stats ?? data.stats!, setMinutes, reset },
  }
}
