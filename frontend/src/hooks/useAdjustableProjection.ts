import { useEffect, useRef, useState } from 'react'
import { usePredictProjectionMutation } from '../store/api/fantasyApi'
import type { PlayerMatchup, ProjectionStats } from '../types/api'

/**
 * One Projections row: the model's minutes and stat line, with a minutes
 * control that re-predicts (POST /projections/predict, debounced) and a reset
 * back to the model's default. Shared by the desktop table row and the phone
 * card.
 *
 * `resetKey` lets the page reset every row at once (phone "Reset to default
 * minutes"): a new value puts the row back on the model's numbers.
 */
export function useAdjustableProjection(matchup: PlayerMatchup, resetKey: number | string = 0) {
  const proj = matchup.projection
  const [predict] = usePredictProjectionMutation()
  const [minutes, setMinutesState] = useState(proj?.default_minutes ?? 0)
  const [stats, setStats] = useState<ProjectionStats | null>(proj?.stats ?? null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  // Minutes the user set by hand stay when only the default moves under them
  // (a teammate switched to out in the lineup): his own number wins.
  const [manual, setManual] = useState(false)

  // Re-sync when the underlying slate changes (opponent switches) or the
  // store recomputes a new default (nightly fold-in) — React reuses row
  // components by key, so stale local minutes/stats would otherwise survive
  // and show the previous slate's numbers. Keyed on stable primitives, not
  // the `proj` object identity, so a same-slate refetch (e.g. RTK Query
  // background revalidation) can't silently wipe an adjusted slider.
  // The date and the side too: two straight games against one opponent are two games.
  const gameKey = `${matchup.game_date}|${matchup.opponent}|${matchup.is_home}|${resetKey}`
  const slateKey = `${gameKey}|${proj?.default_minutes}`
  const [syncedGameKey, setSyncedGameKey] = useState(gameKey)
  const [syncedSlateKey, setSyncedSlateKey] = useState(slateKey)
  if (slateKey !== syncedSlateKey) {
    setSyncedSlateKey(slateKey)
    setSyncedGameKey(gameKey)
    if (!manual || gameKey !== syncedGameKey) {
      setManual(false)
      setMinutesState(proj?.default_minutes ?? 0)
      setStats(proj?.stats ?? null)
    }
  }
  // A slider re-predict still pending from the previous game must not land on this one.
  // (A default that moves under hand-set minutes keeps the pending re-predict: it is still his number.)
  useEffect(() => () => clearTimeout(timer.current), [gameKey])

  const setMinutes = (v: number) => {
    setManual(Math.round(v) !== Math.round(proj?.default_minutes ?? 0))
    setMinutesState(v)
    clearTimeout(timer.current)
    timer.current = setTimeout(async () => {
      try {
        const res = await predict({
          player_name: matchup.player_name, opponent: matchup.opponent,
          is_home: matchup.is_home, minutes: v,
          // Who is out changes the line, not only the minutes: the same teammates as his slate line.
          ...whoIsOut(matchup.pro_team, proj),
        }).unwrap()
        setStats(res.stats)
      } catch { /* ignore transient predict errors */ }
    }, 350)
  }

  // Restore default minutes + the original default-t stats (no network round
  // trip; also cancels any pending re-predict so it can't overwrite them).
  const resetToDefault = () => {
    clearTimeout(timer.current)
    setManual(false)
    setMinutesState(proj?.default_minutes ?? 0)
    setStats(proj?.stats ?? null)
  }
  const defaultMinutes = proj?.default_minutes ?? 0
  const isAdjusted = Math.round(minutes) !== Math.round(defaultMinutes)

  return { proj, minutes, stats, setMinutes, resetToDefault, defaultMinutes, isAdjusted }
}

/**
 * What a re-prediction is told about the teammates out, so its line agrees
 * with the slate's own. Nothing when the slate itself was not told who is out.
 */
export function whoIsOut(
  team: string,
  proj: { out_known?: boolean; out_teammates?: string[]; out_unseen?: string[] } | null | undefined,
): { team?: string; out_teammates?: string[] } {
  if (!proj || proj.out_known === false) return {}
  return { team, out_teammates: [...(proj.out_teammates ?? []), ...(proj.out_unseen ?? [])] }
}

export function fmtProjStat(n: number, integer: boolean): string {
  return integer ? String(Math.round(n)) : n.toFixed(1)
}

/** Shooting % with its makes / attempts, rounded like the rest of the line. */
export function projPctParts(pctVal: number, made: number, att: number, integer: boolean) {
  if (!(att > 0)) return { pct: '—', m: '', a: '', ok: false }
  if (integer) {
    const m = Math.round(made), a = Math.round(att)
    return { pct: a > 0 ? `${Math.round((m / a) * 100)}%` : '—', m: String(m), a: String(a), ok: a > 0 }
  }
  return { pct: `${(pctVal * 100).toFixed(1)}%`, m: made.toFixed(1), a: att.toFixed(1), ok: true }
}
