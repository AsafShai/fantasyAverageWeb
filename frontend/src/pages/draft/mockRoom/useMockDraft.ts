import { useEffect, useMemo, useRef, useState } from 'react'
import { useGetAdpIndexQuery, useGetAdpQuery } from '../../../store/api/fantasyApi'
import { usePersistedState } from '../../../hooks/usePersistedState'
import { useBlendSites } from '../../../hooks/useBlendSites'
import { parseRankingsCsvImport, rankingsCsvFileError } from '../../../utils/draftCsv'
import { EMPTY_RANKINGS, stablePlayerIds, type DraftRankingsState } from '../../../utils/draftRankings'
import { DEFAULT_DRAFT_METRIC } from '../../../utils/adp'
import type { AdpMetric, ProviderMeta } from '../../../types/api'
import {
clearMockClock,
clearMockPaused,
clearMockQueue,
clearMockSession,
readMockClock,
readMockPaused,
readMockSession,
shouldRestorePaused,
writeMockClock,
writeMockPaused,
writeMockSession,
} from '../../../utils/mockDraftPersistence'
import {
applyBotPick,
applyDraftPick,
autoUserPick,
buildUserOrder,
clampMockSettings,
csvHasEnoughPlayers,
createMockSession,
DEFAULT_MOCK_SETTINGS,
isMockComplete,
isUserOnTheClock,
moveUserRosterPlayer,
toggleUntouchable,
pickCount,
runBotsUntilUser,
type MockDraftSettings,
type MockSession
} from '../../../utils/mockDraft'

/** The mock draft: its settings, the running session, the clock and the other teams' picks. */
export function useMockDraft() {
  const [settingsRaw, setSettingsRaw] = usePersistedState<MockDraftSettings>('draft.mock.settings.v2', DEFAULT_MOCK_SETTINGS)
  const settings = useMemo(() => clampMockSettings(settingsRaw), [settingsRaw])
  const [saved] = usePersistedState<DraftRankingsState>('draft.rankings', EMPTY_RANKINGS())
  const hasSaved = saved.order.length > 0
  const [csvOrder, setCsvOrder] = useState<string[] | null>(null)
  const [csvMatched, setCsvMatched] = useState(0)
  const [csvName, setCsvName] = useState<string | null>(null)
  const [setupError, setSetupError] = useState<string | null>(null)
  const [confirmLeave, setConfirmLeave] = useState(false)
  const [restored] = useState(readMockSession)
  const [session, setSession] = useState<MockSession | null>(restored)
  const [clockDeadlineMs, setClockDeadlineMs] = useState<number | null>(null)
  const [clockFrozenSec, setClockFrozenSec] = useState<number | null>(null)
  const [paused, setPaused] = useState(() =>
    restored ? readMockPaused() || shouldRestorePaused(restored) : false,
  )
  const [carriedClock] = useState(() => (restored ? readMockClock() : null))
  const carriedClockPicks = useRef(restored ? restored.picks.length : -1)
  const remainingRef = useRef<number | null>(null)
  const deadlineRef = useRef<number | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  // The bot order has its own site selection, apart from the one the other draft pages share.
  const [botMetric, setBotMetric] = usePersistedState<AdpMetric>('draft.mock.botMetric', DEFAULT_DRAFT_METRIC)
  const [providers, setProviders] = useState<ProviderMeta[] | undefined>(undefined)
  const botBlend = useBlendSites(botMetric, providers, 'draft.mock.bots')
  const botIndex = useGetAdpIndexQuery({
    metric: botMetric,
    sites: botBlend.sitesParam,
    rank_sites: botBlend.rankSitesParam,
  })
  // "Default" for your list is your saved blend: the sites and weights shared with the other draft pages.
  const [userMetric, setUserMetric] = usePersistedState<AdpMetric>('draft.mock.userMetric', DEFAULT_DRAFT_METRIC)
  const userBlend = useBlendSites(userMetric, providers)
  const userIndex = useGetAdpIndexQuery({
    metric: userMetric,
    sites: userBlend.sitesParam,
    rank_sites: userBlend.rankSitesParam,
  })
  const isLoading = userIndex.isLoading || botIndex.isLoading
  const error = userIndex.error ?? botIndex.error
  // Narrowing sites can drop players only an unchecked site lists, so the pool is both lists.
  const indexPlayers = useMemo(() => {
    const seen = new Set<string>()
    return [...(userIndex.data?.players ?? []), ...(botIndex.data?.players ?? [])].filter(
      (p) => !seen.has(p.id) && Boolean(seen.add(p.id)),
    )
  }, [userIndex.data?.players, botIndex.data?.players])
  const prefetchIds = useMemo(
    () => stablePlayerIds(indexPlayers.slice(0, 25).map((p) => p.id)).join(','),
    [indexPlayers],
  )
  const { data: prefetched } = useGetAdpQuery(
    { ids: prefetchIds, include_stats: true, ranked_only: false },
    { skip: prefetchIds.length === 0 },
  )
  if (prefetched?.providers?.length && prefetched.providers !== providers) setProviders(prefetched.providers)
  const defaultOrder = useMemo(() => (userIndex.data?.players ?? []).map((p) => p.id), [userIndex.data?.players])
  const botOrder = useMemo(() => (botIndex.data?.players ?? []).map((p) => p.id), [botIndex.data?.players])
  const needed = pickCount(settings.teams, settings.rounds)

  const patch = (partial: Partial<MockDraftSettings>) => {
    setSettingsRaw((prev) => clampMockSettings({ ...clampMockSettings(prev), ...partial }))
  }

  // Without saved rankings there is nothing for the 'saved' source to read.
  if (!hasSaved && settings.rankingSource === 'saved') patch({ rankingSource: 'default' })

  useEffect(() => {
    writeMockPaused(paused)
  }, [paused])

  useEffect(() => {
    if (session) writeMockSession(session)
    else clearMockSession()
    // only a clock saved by the pagehide handler below is ever fresh enough to restore
    clearMockClock()
  }, [session])

  useEffect(() => {
    if (!session || isMockComplete(session)) return
    // ticked, not just written on the way out: a tab killed outright never gets
    // pagehide, and the value is one number, so writing it often is free
    const save = () => {
      const left =
        deadlineRef.current != null
          ? Math.max(0, (deadlineRef.current - Date.now()) / 1000)
          : remainingRef.current
      if (left != null && left > 0) writeMockClock(left)
    }
    const ticker = window.setInterval(save, 2000)
    window.addEventListener('pagehide', save)
    document.addEventListener('visibilitychange', save)
    return () => {
      window.clearInterval(ticker)
      window.removeEventListener('pagehide', save)
      document.removeEventListener('visibilitychange', save)
    }
  }, [session])

  const importCsv = (file: File) => {
    setSetupError(null)
    const fileError = rankingsCsvFileError(file)
    if (fileError) {
      setSetupError(fileError)
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      const result = parseRankingsCsvImport(
        String(reader.result || ''),
        indexPlayers.map((p) => ({ id: p.id, name: p.name })),
        { minMatched: needed },
      )
      if (!result.ok) {
        setCsvOrder(null)
        setCsvMatched(0)
        setCsvName(null)
        setSetupError(result.error)
        return
      }
      if (!csvHasEnoughPlayers(result.matched, settings.teams, settings.rounds)) {
        setCsvOrder(null)
        setCsvMatched(result.matched)
        setCsvName(file.name)
        setSetupError(
          `That CSV matched ${result.matched} players; this mock needs at least ${needed} (league size × rounds).`,
        )
        return
      }
      setCsvOrder(result.order)
      setCsvMatched(result.matched)
      setCsvName(file.name)
      patch({ rankingSource: 'csv' })
    }
    reader.readAsText(file)
  }

  const startMock = () => {
    setSetupError(null)
    const next = clampMockSettings(settings)
    if (Math.min(defaultOrder.length, botOrder.length) < needed) {
      setSetupError(`Need at least ${needed} ranked players to start this mock.`)
      return
    }
    if (next.rankingSource === 'saved' && !hasSaved) {
      setSetupError('Save a board on Pre-Draft Rankings first, or choose Default.')
      return
    }
    if (next.rankingSource === 'csv') {
      if (!csvOrder) {
        setSetupError('Import a Pre-Draft Rankings CSV first.')
        return
      }
      if (!csvHasEnoughPlayers(csvMatched, next.teams, next.rounds)) {
        setSetupError(`That CSV matched ${csvMatched} players; this mock needs at least ${needed}.`)
        return
      }
    }
    const userOrder = buildUserOrder(defaultOrder, next.rankingSource, saved.order, csvOrder ?? [])
    let live = createMockSession({
      settings: next,
      defaultOrder,
      botOrder,
      userOrder,
      players: indexPlayers,
    })
    if (next.botDelaySec === 0) live = runBotsUntilUser(live)
    carriedClockPicks.current = -1
    clearMockQueue()
    clearMockClock()
    clearMockPaused()
    setPaused(false)
    remainingRef.current = null
    deadlineRef.current = null
    setClockDeadlineMs(null)
    setClockFrozenSec(null)
    setSession(live)
  }

  const leaveRoom = () => {
    // an in-app dialog rather than window.confirm: a browser that suppresses
    // native dialogs returns false, which silently trapped the user in the room
    if (session && !isMockComplete(session) && session.picks.length > 0) {
      setConfirmLeave(true)
      return
    }
    discardSession()
  }

  const discardSession = () => {
    setConfirmLeave(false)
    carriedClockPicks.current = -1
    clearMockQueue()
    clearMockClock()
    clearMockPaused()
    setSession(null)
    setClockDeadlineMs(null)
    setClockFrozenSec(null)
    setPaused(false)
    remainingRef.current = null
    deadlineRef.current = null
  }

  const freezeClock = () => {
    const left =
      deadlineRef.current != null ? Math.max(0, (deadlineRef.current - Date.now()) / 1000) : remainingRef.current
    remainingRef.current = left
    deadlineRef.current = null
    setClockFrozenSec(left)
    setClockDeadlineMs(null)
  }

  const onDraft = (playerId: string) => {
    setSession((cur) => {
      if (paused || !cur || !isUserOnTheClock(cur)) return cur
      let next = applyDraftPick(cur, playerId)
      if (cur.botDelaySec === 0) next = runBotsUntilUser(next)
      return next
    })
  }

  const onToggleUntouchable = (playerId: string) => {
    setSession((cur) => {
      if (!cur) return cur
      const next = toggleUntouchable(cur, playerId)
      if (next.botDelaySec !== 0 || isUserOnTheClock(next) || isMockComplete(next)) return next
      return runBotsUntilUser(next)
    })
  }

  const onMoveRoster = (fromIndex: number, toIndex: number) => {
    setSession((cur) => (cur ? moveUserRosterPlayer(cur, fromIndex, toIndex) : cur))
  }

  const onSimToPick = () => {
    setSession((cur) => {
      if (!cur || paused || isMockComplete(cur) || isUserOnTheClock(cur) || cur.botDelaySec === 0) return cur
      return runBotsUntilUser(cur)
    })
  }

  // The clock restarts only when the pick, whose turn it is, or completion
  // changes; reading `session`/`paused`/`carriedClock` here without depending
  // on them is deliberate, since any other session edit must not restart it.
  const picksMade = session?.picks.length
  const userOnClock = session && isUserOnTheClock(session)
  const mockComplete = session && isMockComplete(session)
  useEffect(() => {
    if (!session || isMockComplete(session)) {
      remainingRef.current = null
      deadlineRef.current = null
      // Syncing the pick clock with wall-clock time for the new turn.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setClockDeadlineMs(null)
      setClockFrozenSec(null)
      return
    }
    const user = isUserOnTheClock(session)
    const duration = user ? session.userClockSec : session.botDelaySec
    const carried = session.picks.length === carriedClockPicks.current ? carriedClock : null
    remainingRef.current = duration === 0 ? null : (carried ?? duration)
    setClockFrozenSec(null)
    if (duration === 0) {
      deadlineRef.current = null
      setClockDeadlineMs(null)
      return
    }
    // A restored draft holds its clock until the user resumes; re-running this
    // effect must not start one, so the check is on paused rather than a one-shot.
    if (paused) {
      const left = remainingRef.current ?? duration
      deadlineRef.current = null
      setClockFrozenSec(left)
      setClockDeadlineMs(null)
      return
    }
    const deadline = Date.now() + (remainingRef.current ?? duration) * 1000
    deadlineRef.current = deadline
    setClockDeadlineMs(deadline)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- see the comment above picksMade
  }, [picksMade, userOnClock, mockComplete])

  useEffect(() => {
    if (paused || !session || isMockComplete(session)) return
    const user = isUserOnTheClock(session)
    const duration = user ? session.userClockSec : session.botDelaySec
    if (duration === 0) return
    const remaining = remainingRef.current ?? duration
    const started = Date.now()
    const deadline = started + remaining * 1000
    deadlineRef.current = deadline
    setClockDeadlineMs(deadline)
    setClockFrozenSec(null)
    const timer = window.setTimeout(() => {
      setSession((cur) => {
        if (!cur || isMockComplete(cur)) return cur
        if (user) {
          if (!isUserOnTheClock(cur)) return cur
          let next = autoUserPick(cur)
          if (cur.botDelaySec === 0) next = runBotsUntilUser(next)
          return next
        }
        if (isUserOnTheClock(cur)) return cur
        return applyBotPick(cur)
      })
    }, remaining * 1000)
    return () => {
      window.clearTimeout(timer)
      remainingRef.current = Math.max(0, remaining - (Date.now() - started) / 1000)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- see the comment above picksMade
  }, [paused, picksMade, mockComplete, userOnClock])

  // Starting while a changed order is loading would draft from the previous one.
  const ordersLoading = userIndex.isFetching || botIndex.isFetching

  return {
    settings, hasSaved, csvOrder, csvMatched, csvName, setupError, confirmLeave, setConfirmLeave, session,
    clockDeadlineMs, clockFrozenSec, paused, setPaused, fileRef, botMetric, setBotMetric, botBlend, botIndex,
    userMetric, setUserMetric, userBlend, userIndex, isLoading, error, needed, patch, importCsv, startMock, leaveRoom,
    discardSession, freezeClock, onDraft, onToggleUntouchable, onMoveRoster, onSimToPick, ordersLoading,
  }
}
