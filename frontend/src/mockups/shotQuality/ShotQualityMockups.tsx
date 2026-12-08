// /mockups/shot-quality — static mockups for the shot-quality and shooting-
// regression proposal (plans/shot_quality_regression_plan.md). Behind
// VITE_FF_SHOT_QUALITY_MOCKUPS, not in the nav, never calls the API.
import RegressionBoardMockup from './RegressionBoardMockup'
import ShootingBreakdownCard from './ShootingBreakdownCard'
import { MockSection } from './bits'
import { NAW, SAMPLE_AS_OF } from './sampleData'

const PHONES = [['player', 'Player page · Stats tab'], ['board', 'Trends · Shooting · Season']] as const

function PlayerHeader() {
  return (
    <div className="mb-6 flex flex-col sm:flex-row gap-6 items-start">
      <div className="shrink-0 w-24 h-24 rounded-full bg-gray-200 dark:bg-gray-700 border border-gray-200 dark:border-gray-600 flex items-center justify-center text-3xl text-gray-400">🏀</div>
      <div className="min-w-0">
        <h1 className="text-3xl font-bold bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent mb-1">
          {NAW.name}
          <span className="ml-2 text-gray-500 dark:text-gray-400 font-semibold text-2xl">#{NAW.jersey}</span>
        </h1>
        <p className="text-gray-700 dark:text-gray-300 text-lg mb-2">{NAW.team} ({NAW.abbr}) · {NAW.position}</p>
        <span className="inline-flex items-center text-xs font-medium px-2 py-0.5 rounded bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 border border-blue-300 dark:border-blue-800">
          Rostered by DORELIT
        </span>
      </div>
    </div>
  )
}

export default function ShotQualityMockups() {
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 p-4">
      <div className="max-w-screen-2xl mx-auto">
        <div className="mb-8 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/20 px-4 py-3 text-sm text-amber-900 dark:text-amber-200">
          <span className="font-bold">Mockup, sample data.</span> Nothing on this page is wired to the API. Shooting numbers are real
          Hawks totals and ESPN play-by-play shots as of {SAMPLE_AS_OF}; owners are made up. Descriptive only: no projections, and
          z-scores and rankings are untouched. Plan: <code className="text-xs">plans/shot_quality_regression_plan.md</code>.
        </div>

        <div className="max-w-5xl mx-auto">
          <MockSection step="1" title="Player page · Stats tab" where="Shooting Breakdown is a new card under Fantasy Value, which stays as it is">
            <PlayerHeader />
            <div className="mb-6 grid grid-cols-3 gap-1 rounded-xl bg-gray-100 p-1 dark:bg-gray-800 text-sm font-semibold">
              <span className="rounded-lg px-3 py-2 text-center bg-blue-600 text-white shadow-sm">Stats</span>
              <span className="rounded-lg px-3 py-2 text-center text-gray-500 dark:text-gray-400">Games</span>
              <span className="rounded-lg px-3 py-2 text-center text-gray-500 dark:text-gray-400">Fantasy</span>
            </div>
            <div className="mb-6 rounded-lg border border-dashed border-gray-300 dark:border-gray-600 px-4 py-6 text-center text-sm text-gray-400 dark:text-gray-500">
              Fantasy Value card, unchanged
            </div>
            <ShootingBreakdownCard />
            <div className="rounded-lg border border-dashed border-gray-300 dark:border-gray-600 px-4 py-6 text-center text-sm text-gray-400 dark:text-gray-500">
              Stats · Previous Seasons · Trends continue below, unchanged
            </div>
          </MockSection>
        </div>

        <MockSection step="2" title="Player Trends · Shooting · Season" where="the existing tab, upgraded in place (no new page)">
          <RegressionBoardMockup />
        </MockSection>

        <MockSection step="3" title="On a phone (mobile redesign)" where="the same two screens in the redesign's cards, switches and table, at 390 px">
          <div className="flex flex-wrap justify-center gap-10">
            {PHONES.map(([view, label]) => (
              <figure key={view} className="m-0 flex flex-col items-center gap-2">
                <div className="h-[860px] w-[406px] max-w-full overflow-hidden rounded-[2.75rem] border-8 border-gray-900 bg-white shadow-xl dark:border-gray-600">
                  <iframe title={`Phone mockup: ${label}`} src={`/mockups/shot-quality/phone/${view}`} className="h-full w-full border-0" />
                </div>
                <figcaption className="text-sm text-gray-600 dark:text-gray-300">
                  {label} · <a className="text-blue-600 dark:text-blue-400 underline" href={`/mockups/shot-quality/phone/${view}`}>open on its own</a>
                </figcaption>
              </figure>
            ))}
          </div>
        </MockSection>
      </div>
    </div>
  )
}
