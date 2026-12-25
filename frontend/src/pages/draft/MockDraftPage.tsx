import { lazy, Suspense, type ReactNode } from 'react'
import { type BlendSites } from '../../hooks/useBlendSites'
import BlendWeightsPanel from '../../components/draft/BlendWeightsPanel'
import { getErrorMessage } from '../../utils/errorMessage'
import LoadingSpinner from '../../components/LoadingSpinner'
import ErrorMessage from '../../components/ErrorMessage'
import LeagueSettingsFields, { Stepper } from '../../components/draft/LeagueSettingsFields'
import ConfirmDialog from '../../components/draft/ConfirmDialog'
import { BLEND_LABEL, SITE_LABEL } from '../../utils/adp'
import type { AdpMetric } from '../../types/api'
import {
csvHasEnoughPlayers, type RankingSource
} from '../../utils/mockDraft'
import { Toggle, Card, Heading, Button, Checkbox } from '../../ui'
import { useMockDraft } from './mockRoom/useMockDraft'

const MockDraftRoom = lazy(() => import('./MockDraftRoom'))

const SOURCE_LABEL: Record<RankingSource, string> = {
  saved: 'Saved rankings',
  default: 'Default',
  csv: 'Import CSV',
}

function Choice<T extends string | number>({
  value,
  selected,
  onClick,
  children,
  disabled,
}: {
  value: T
  selected: boolean
  onClick: (value: T) => void
  children: string
  disabled?: boolean
}) {
  return (
    <Toggle
      on={selected}
      look="outline"
      disabled={disabled}
      onClick={() => onClick(value)}
      className="rounded-md px-3 py-1.5 min-h-11"
    >
      {children}
    </Toggle>
  )
}

/** Blend Rank / Blend ADP, the sites in the blend and optional weights. */
function BlendOrderFields({
  metric,
  onMetric,
  blend,
}: {
  metric: AdpMetric
  onMetric: (metric: AdpMetric) => void
  blend: BlendSites
}) {
  return (
    <>
      <div className="mt-2 flex flex-wrap gap-2">
        {(['rank', 'adp'] as AdpMetric[]).map((key) => (
          <Choice key={key} value={key} selected={metric === key} onClick={onMetric}>
            {BLEND_LABEL[key]}
          </Choice>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted">Sites</span>
        {blend.available.map((site) => (
          <label key={site} className="inline-flex min-h-11 items-center gap-1.5 text-sm cursor-pointer">
            <Checkbox
              checked={blend.sites.includes(site)}
              onChange={() => blend.toggle(site)}
            />
            {SITE_LABEL[site]}
          </label>
        ))}
      </div>
      <div className="mt-1">
        <BlendWeightsPanel sites={blend.sites} weights={blend.weights} />
      </div>
    </>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card as="section" look="raised" className="p-5 space-y-6">
      <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">{title}</h2>
      {children}
    </Card>
  )
}

export default function MockDraftPage() {
  const {
    settings, hasSaved, csvOrder, csvMatched, csvName, setupError, confirmLeave, setConfirmLeave, session,
    clockDeadlineMs, clockFrozenSec, paused, setPaused, fileRef, botMetric, setBotMetric, botBlend, botIndex,
    userMetric, setUserMetric, userBlend, userIndex, isLoading, error, needed, patch, importCsv, startMock, leaveRoom,
    discardSession, freezeClock, onDraft, onToggleUntouchable, onMoveRoster, onSimToPick, ordersLoading,
  } = useMockDraft()

  if (isLoading && !(userIndex.data && botIndex.data)) return <LoadingSpinner />
  if (error) return <ErrorMessage message={getErrorMessage(error, 'Failed to load players')} />

  if (session) {
    return (
      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 pb-8 min-w-0 overflow-x-hidden">
        <Suspense fallback={<LoadingSpinner />}>
          <MockDraftRoom
            session={session}
            clockDeadlineMs={clockDeadlineMs}
            clockFrozenSec={clockFrozenSec}
            paused={paused}
            onDraft={onDraft}
            onToggleUntouchable={onToggleUntouchable}
            onMoveRoster={onMoveRoster}
            onSimToPick={onSimToPick}
            onPause={() => {
              freezeClock()
              setPaused(true)
            }}
            onResume={() => setPaused(false)}
            onLeave={leaveRoom}
          />
        </Suspense>
        {confirmLeave ? (
          <ConfirmDialog
            title="Leave this mock draft?"
            message="Your picks will not be saved."
            confirmLabel="Leave draft"
            onConfirm={discardSession}
            onCancel={() => setConfirmLeave(false)}
          />
        ) : null}
      </div>
    )
  }

  const csvOk = csvOrder && csvHasEnoughPlayers(csvMatched, settings.teams, settings.rounds)

  return (
    <div className="max-w-xl mx-auto px-4 sm:px-6 pb-10">
      <Heading as="h1" size="page" className="text-ink-2">Mock Draft</Heading>
      <p className="text-sm text-muted mt-1">
        Practice a snake or 3RR draft against bots. Your settings shape your own list and auto-picks; bot settings
        decide how the bots draft.
      </p>

      <div className="mt-5 space-y-4">
        <Section title="League">
          <LeagueSettingsFields
            value={settings}
            onChange={(league) => patch(league)}
          />
        </Section>

        <Section title="Your settings">
          <Stepper
            label="Your first-round pick"
            value={settings.userPick}
            min={1}
            max={settings.teams}
            onChange={(userPick) => patch({ userPick })}
          />

          <div>
            <div className="text-sm font-medium text-ink-2">Your pick time</div>
            <div className="text-xs text-faint mt-0.5">At 0:00 the best remaining player on your board is drafted.</div>
            <div className="mt-2 flex flex-wrap gap-2">
              <Choice value={30} selected={settings.userClockSec === 30} onClick={(userClockSec) => patch({ userClockSec })}>
                30 seconds
              </Choice>
              <Choice value={60} selected={settings.userClockSec === 60} onClick={(userClockSec) => patch({ userClockSec })}>
                60 seconds
              </Choice>
              <Choice value={0} selected={settings.userClockSec === 0} onClick={(userClockSec) => patch({ userClockSec })}>
                Unlimited
              </Choice>
            </div>
          </div>

          <div>
            <div className="text-sm font-medium text-ink-2">Draft rankings from</div>
            <div className="text-xs text-faint mt-0.5">Orders your list and decides your auto-picks.</div>
            <div className="mt-2 flex flex-wrap gap-2">
              {(['saved', 'default', 'csv'] as RankingSource[]).map((source) => (
                <Choice
                  key={source}
                  value={source}
                  selected={settings.rankingSource === source}
                  disabled={source === 'saved' && !hasSaved}
                  onClick={(rankingSource) => patch({ rankingSource })}
                >
                  {source === 'saved' && !hasSaved ? 'Saved rankings (none)' : SOURCE_LABEL[source]}
                </Choice>
              ))}
            </div>
            {settings.rankingSource === 'default' ? (
              <div className="mt-3">
                <div className="text-xs text-faint">
                  Your blend. Sites and weights are shared with the Draft Board and Rankings pages.
                </div>
                <BlendOrderFields metric={userMetric} onMetric={setUserMetric} blend={userBlend} />
              </div>
            ) : null}
            {settings.rankingSource === 'csv' ? (
              <div className="mt-3">
                <input
                  ref={fileRef}
                  aria-label="Import CSV"
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    e.target.value = ''
                    if (file) importCsv(file)
                  }}
                />
                <Button size="touch"
                  onClick={() => fileRef.current?.click()}
                  className="text-xs sm:text-sm text-inherit"
                >
                  Choose CSV
                </Button>
                {csvName ? (
                  <p className="mt-2 text-xs text-muted">
                    {csvName}
                    {csvOk ? ` · ${csvMatched} matched` : ` · ${csvMatched} matched (need ${needed})`}
                  </p>
                ) : (
                  <p className="mt-2 text-xs text-faint">Export CSV from Pre-Draft Rankings, then import it here.</p>
                )}
              </div>
            ) : null}
          </div>
        </Section>

        <Section title="Bot settings">
          <div>
            <div className="text-sm font-medium text-ink-2">Bot pick time</div>
            <div className="text-xs text-faint mt-0.5">Immediate jumps to your next pick after you draft.</div>
            <div className="mt-2 flex flex-wrap gap-2">
              <Choice value={0} selected={settings.botDelaySec === 0} onClick={(botDelaySec) => patch({ botDelaySec })}>
                Immediate
              </Choice>
              <Choice
                value={settings.botDelaySec === 0 ? 3 : settings.botDelaySec}
                selected={settings.botDelaySec > 0}
                onClick={(botDelaySec) => patch({ botDelaySec })}
              >
                Timed
              </Choice>
            </div>
            {settings.botDelaySec > 0 ? (
              <div className="mt-3">
                <Stepper
                  label="Seconds between bot picks"
                  value={settings.botDelaySec}
                  min={1}
                  max={10}
                  onChange={(botDelaySec) => patch({ botDelaySec })}
                />
              </div>
            ) : null}
          </div>

          <div>
            <div className="text-sm font-medium text-ink-2">Draft order</div>
            <div className="text-xs text-faint mt-0.5">
              Bots draft from this list and fill their open roster spots. Early on they mostly take the top player who
              fits; as the draft goes on they reach further down the list more often. Set here only.
            </div>
            <BlendOrderFields metric={botMetric} onMetric={setBotMetric} blend={botBlend} />
          </div>
        </Section>

        {setupError ? <p className="text-sm text-danger">{setupError}</p> : null}

        <Button variant="primary"
          onClick={startMock}
          disabled={ordersLoading}
          size="md" className="w-full py-2.5 font-semibold"
        >
          {ordersLoading ? 'Loading rankings…' : 'Start Mock Draft'}
        </Button>
      </div>
    </div>
  )
}
