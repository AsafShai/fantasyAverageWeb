import type { ReactNode } from 'react'
import type { CustomDateRange, ShootingBreakdownResponse, TimePeriod } from '../../types/api'
import { cx } from '../../ui'
import { getErrorMessage } from '../../utils/errorMessage'
import ErrorMessage from '../ErrorMessage'
import LoadingSpinner from '../LoadingSpinner'
import { isNoGames, useShootingTab } from './useShootingTab'

export interface ShootingTabProps {
  playerId: string
  timePeriod?: TimePeriod
  customRange?: CustomDateRange | null
}

export interface ShootingContentProps {
  data: ShootingBreakdownResponse
  baselineSeasons: number
  onBaselineChange: (n: number) => void
  /** a new time frame is loading: what shows is the previous one, so it can't be shared yet */
  refreshing?: boolean
}

/** Loads a player's shooting and shows the empty, loading and error states around `children`. */
export function ShootingTabGate({ playerId, timePeriod = 'season', customRange = null, emptyClassName, loadingClassName, className, children }: ShootingTabProps & {
  emptyClassName: string
  loadingClassName: string
  className?: string
  children: (content: ShootingContentProps) => ReactNode
}) {
  const { data, error, isLoading, isFetching, choice, setChoice } = useShootingTab(playerId, timePeriod, customRange)
  if (timePeriod === 'custom' && !customRange) return <p className={emptyClassName}>Pick the dates above.</p>
  if (isLoading) return <div className={loadingClassName}><LoadingSpinner /></div>
  if (isNoGames(error)) return <p className={emptyClassName}>No games this season yet.</p>
  if (error || !data) return <ErrorMessage message={getErrorMessage(error, 'Failed to load shooting')} />
  return (
    <div className={cx(className, isFetching && 'opacity-60 transition-opacity')} aria-busy={isFetching}>
      {children({ data, baselineSeasons: choice, onBaselineChange: setChoice, refreshing: isFetching })}
    </div>
  )
}
