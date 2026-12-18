import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import type { CustomDateRange, TimePeriod } from '../types/api'
import TimePeriodSelector from '../components/TimePeriodSelector'
import { TradeImpact, type TradeEffectPreset } from '../components/rosterLab/TradeImpact'

/** What a trade does to my roster. Opens empty, or with a trade handed over from the Trade Analyzer. */
export default function TradeEffect() {
  const location = useLocation()
  const navigate = useNavigate()
  // Read once: the hand-over is then taken off the history entry, so a refresh or Back does not apply it again.
  const [preset] = useState(() => (location.state as { tradeEffect?: TradeEffectPreset } | null)?.tradeEffect ?? null)
  const [timePeriod, setTimePeriod] = useState<TimePeriod>(preset?.timePeriod ?? 'season')
  const [customRange, setCustomRange] = useState<CustomDateRange | null>(preset?.customRange ?? null)

  // Coming from the Trade Analyzer's link, far down that page: start at the top here.
  useEffect(() => {
    if (!preset) return
    window.scrollTo(0, 0)
    navigate('.', { replace: true, state: null })
  }, [preset, navigate])

  return (
    <div className="max-w-none mx-auto px-2 sm:px-4 py-3">
      <div className="text-center mb-3">
        <h1 className="text-2xl font-bold bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent mb-1">
          ⚖️ Trade Roster Effect
        </h1>
        <p className="text-sm text-gray-600 dark:text-gray-300 max-w-2xl mx-auto">
          Mark your roster, put players into the trade, and see what it does to your roster in every category
        </p>
      </div>
      <section className="mb-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-2" aria-label="Stats period">
        <h2 className="text-sm font-semibold text-gray-800 dark:text-gray-100">Stats period</h2>
        <TimePeriodSelector value={timePeriod} onChange={setTimePeriod} customRange={customRange} onCustomRangeChange={setCustomRange} />
      </section>
      <TradeImpact timePeriod={timePeriod} customRange={customRange} preset={preset} />
    </div>
  )
}
