import { useMemo, type ReactNode } from 'react'
import { PhoneCard, Chip, ChipRow, Checkbox, PhoneNotice } from '../../ui'
import { useMyTeam } from '../../context/MyTeamContext'
import { useTabPrefs } from '../shell/tabPrefs'
import { CATALOG, GROUP_ORDER, MAX_TABS, MIN_TABS, PRESETS, getTab, type TabDef } from '../shell/tabs'
import { startPageGroups, useStartPage } from '../../utils/startPage'

/*
 * Phone settings (the ⚙ in the header): my team, the category weights and the
 * tab bar. The bar under this page is the live preview, so there is no Save:
 * every change is already in it and in this browser's storage.
 */

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-(--mr-primary-2)'
const LIST = 'overflow-hidden rounded-xl bg-mr-sunken'
const ROW = 'flex min-h-14 items-center gap-2 pr-1 pl-2 [&+li]:border-t [&+li]:border-mr-divider'
const NAME = 'flex min-w-0 flex-1 flex-col text-left text-[15px] font-semibold'
const SUB = 'text-xs/[1.35] font-normal text-mr-muted'
const ICON_BUTTON = `inline-flex h-11 w-10 shrink-0 cursor-pointer items-center justify-center rounded-[10px] text-mr-text-2! disabled:cursor-default disabled:text-(--mr-grabber)! ${FOCUS}`

function TabIcon({ tab }: { tab: TabDef }) {
  return (
    <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-(--mr-primary-soft) text-mr-primary" aria-hidden="true">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d={tab.icon} />
      </svg>
    </span>
  )
}

function Arrow({ up }: { up: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={up ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'} />
    </svg>
  )
}

export default function SettingsPage({ weightsPanel }: { weightsPanel?: ReactNode }) {
  const { teams, myTeam, myTeamId, setMyTeamId } = useMyTeam()
  const { tabs: ids, labels, setTabs, setLabels, reset } = useTabPrefs()
  const { id: startPage, setId: setStartPage } = useStartPage()
  const startGroups = startPageGroups('Home')
  const startLabel = startGroups.flatMap(group => group.items).find(item => item.id === startPage)?.label ?? 'Home'

  const inBar = useMemo(() => ids.map(getTab).filter((t): t is TabDef => t !== undefined), [ids])
  const full = inBar.length >= MAX_TABS
  const atMin = inBar.length <= MIN_TABS
  const samePreset = (tabs: string[]) => tabs.length === ids.length && tabs.every((id, i) => id === ids[i])

  const move = (index: number, by: -1 | 1) => {
    const next = ids.slice()
    ;[next[index], next[index + by]] = [next[index + by], next[index]]
    setTabs(next)
  }

  const groups = GROUP_ORDER.map((group) => ({
    group,
    items: CATALOG.filter((t) => t.group === group && !ids.includes(t.id)),
  })).filter((g) => g.items.length > 0)

  return (
    <div className="mr-page">
      <h1 className="mr-h1 px-0.5">Settings</h1>

      <PhoneCard title="My team" id="my-team">
        <p className="mr-meta leading-[1.45]">Used by the My Team shortcut and highlighted across the site.</p>
        <label className="mr-select mr-native-select mr-wide">
          <span className="mr-select-label">{myTeam ? myTeam.team_name : 'Select my team'}</span>
          <span className="mr-caret" aria-hidden="true">▾</span>
          <select
            aria-label="My team"
            value={myTeamId ?? ''}
            onChange={(e) => setMyTeamId(e.target.value === '' ? null : Number(e.target.value))}
          >
            <option value="">{myTeam ? 'Clear' : 'Select my team'}</option>
            {teams.map((team) => (
              <option key={team.team_id} value={team.team_id}>
                {team.team_name}
              </option>
            ))}
          </select>
        </label>
      </PhoneCard>

      <PhoneCard title="First page" id="first-page">
        <p className="mr-meta leading-[1.45]">Shown when you open the site. Any page listed here, even if it is not in the tab bar.</p>
        <label className="mr-select mr-native-select mr-wide">
          <span className="mr-select-label">{startLabel}</span>
          <span className="mr-caret" aria-hidden="true">▾</span>
          <select
            aria-label="First page"
            value={startPage}
            onChange={(e) => setStartPage(e.target.value)}
          >
            {startGroups.map(({ group, items }) => (
              <optgroup key={group} label={group}>
                {items.map((item) => (
                  <option key={item.id} value={item.id}>{item.label}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
      </PhoneCard>

      {weightsPanel}

      <PhoneCard
        title="Tab bar"
        action={
          <button type="button" className="mr-link" onClick={reset}>
            Reset
          </button>
        }
      >
        <p className="mr-meta leading-[1.45]">
          Pick {MIN_TABS} to {MAX_TABS} tabs. Changes show in the bar below right away, and every page stays in the ☰ menu.
        </p>

        <ChipRow label="Presets" wrap>
          {PRESETS.map((p) => (
            <Chip key={p.id} selected={samePreset(p.tabs)} onClick={() => setTabs(p.tabs)}>
              {p.label}
            </Chip>
          ))}
        </ChipRow>

        <div className="mt-1 flex items-baseline justify-between">
          <h3 className="font-bold" style={{ fontSize: 14 }}>In your tab bar</h3>
          <span className="mr-num mr-meta">{inBar.length} of {MAX_TABS}</span>
        </div>
        <ol className={LIST} aria-label="Tabs in your bar">
          {inBar.map((tab, i) => (
            <li key={tab.id} className={ROW}>
              <span className="mr-num w-[18px] text-center text-compact font-semibold text-mr-muted">{i + 1}</span>
              <TabIcon tab={tab} />
              <span className={NAME}>
                {tab.label}
                {tab.group === 'Shortcuts' && (
                  <span className={SUB}>
                    {tab.needsTeam && !myTeam ? 'Choose my team above first' : tab.description}
                  </span>
                )}
              </span>
              <button type="button" className={ICON_BUTTON} aria-label={`Move ${tab.label} earlier`} disabled={i === 0} onClick={() => move(i, -1)}>
                <Arrow up />
              </button>
              <button type="button" className={ICON_BUTTON} aria-label={`Move ${tab.label} later`} disabled={i === inBar.length - 1} onClick={() => move(i, 1)}>
                <Arrow up={false} />
              </button>
              <button
                type="button"
                className={`${ICON_BUTTON} enabled:text-mr-down!`}
                aria-label={`Remove ${tab.label}`}
                disabled={atMin}
                onClick={() => setTabs(ids.filter((id) => id !== tab.id))}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <path d="M6 12h12" />
                </svg>
              </button>
            </li>
          ))}
        </ol>
        {atMin && <p className="mr-meta">Keep at least {MIN_TABS} tabs.</p>}

        <h3 className="font-bold" style={{ fontSize: 14 }}>Add to the bar</h3>
        {full && <PhoneNotice className="py-2.5 text-compact font-medium" role="status">The bar is full. Remove a tab to add another.</PhoneNotice>}
        {groups.map(({ group, items }) => (
          <section key={group} className="flex flex-col gap-1" aria-label={group}>
            <h4 className="px-0.5 text-xs/normal font-semibold text-mr-muted">
              {group}
              {group === 'Shortcuts' && <span className="font-normal"> · jump to your team, recent pages or search</span>}
            </h4>
            <ul className={LIST}>
              {items.map((tab) => (
                <li key={tab.id} className={ROW}>
                  <button
                    type="button"
                    className={`group flex min-h-14 w-full cursor-pointer items-center gap-2 py-1.5 pr-2 pl-0 disabled:cursor-default disabled:opacity-50 ${FOCUS}`}
                    disabled={full}
                    aria-label={`Add ${tab.label}`}
                    onClick={() => setTabs([...ids, tab.id])}
                  >
                    <TabIcon tab={tab} />
                    <span className={NAME}>
                      {tab.label}
                      {tab.description && <span className={SUB}>{tab.description}</span>}
                    </span>
                    <span className="shrink-0 px-2 py-1.5 text-compact font-semibold text-mr-primary group-disabled:text-mr-faint" aria-hidden="true">+ Add</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </PhoneCard>

      <PhoneCard title="Display">
        <label className="flex min-h-11 items-center justify-between gap-3 text-[15px] font-medium">
          <span>Show tab labels</span>
          <Checkbox
            role="switch"
            className="mr-switch"
            checked={labels}
            onChange={(e) => setLabels(e.target.checked)}
          />
        </label>
      </PhoneCard>

      <p className="mr-meta mb-1 text-center">Saved on this device only.</p>
    </div>
  )
}
