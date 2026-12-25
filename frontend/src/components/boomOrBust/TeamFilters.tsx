import { FREE_AGENTS, anyFilter, NO_FILTERS, type LineupFilter, type SurpriseFilters, type FilterOption } from './filters';
import { useMobileRedesign } from '../../mobile/flag';
import { SelectSheet, Segmented, PhoneButton } from '../../ui';

const LINEUPS: { value: LineupFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'started', label: 'Started' },
  { value: 'benched', label: 'Benched' },
];

/** Who the cards show: one fantasy team, one NBA team, and starters or the
 * bench (always there, on All). Teams and spots are the ones of each night. */
export function TeamFilters({
  filters, onChange, fantasyTeams, nbaTeams,
}: {
  filters: SurpriseFilters; onChange: (next: SurpriseFilters) => void;
  fantasyTeams: FilterOption[]; nbaTeams: FilterOption[];
}) {
  const mobile = useMobileRedesign();
  // Free agents have no lineup spot, so the two never hold together: picking
  // one lets go of the other instead of leaving an empty page.
  const setFantasy = (fantasyTeam: string) =>
    onChange({ ...filters, fantasyTeam, lineup: fantasyTeam === FREE_AGENTS ? 'all' : filters.lineup });
  const setNba = (nbaTeam: string) => onChange({ ...filters, nbaTeam });
  const setLineup = (lineup: LineupFilter) =>
    onChange({ ...filters, lineup, fantasyTeam: lineup !== 'all' && filters.fantasyTeam === FREE_AGENTS ? '' : filters.fantasyTeam });
  const active = anyFilter(filters);
  if (mobile) {
    return (
      <>
        <div className="mr-frow">
          <SelectSheet id="bob-fantasy" label="Fantasy team" value={filters.fantasyTeam} onChange={setFantasy}
            options={[{ value: '', label: 'All fantasy teams' }, ...fantasyTeams]} />
          <SelectSheet id="bob-nba" label="NBA team" value={filters.nbaTeam} onChange={setNba}
            options={[{ value: '', label: 'All NBA teams' }, ...nbaTeams]} />
        </div>
        {/* Its own row: beside the two pickers the control ran off the screen. */}
        <div className="mr-frow">
          <Segmented size="sm" label="Lineup" options={LINEUPS} value={filters.lineup} onChange={setLineup} />
          {active && <PhoneButton size="sm" onClick={() => onChange(NO_FILTERS)}>Clear</PhoneButton>}
        </div>
      </>
    );
  }
  return (
    <div className="pr-players">
      <label className="pr-field">
        <span className="pr-label">Fantasy team</span>
        <select className="pr-select min-h-8 min-w-40 px-2.5" value={filters.fantasyTeam} onChange={(e) => setFantasy(e.target.value)}>
          <option value="">All fantasy teams</option>
          {fantasyTeams.map((team) => <option key={team.value} value={team.value}>{team.label}</option>)}
        </select>
      </label>
      <label className="pr-field">
        <span className="pr-label">NBA team</span>
        <select className="pr-select min-h-8 min-w-40 px-2.5" value={filters.nbaTeam} onChange={(e) => setNba(e.target.value)}>
          <option value="">All NBA teams</option>
          {nbaTeams.map((team) => <option key={team.value} value={team.value}>{team.label}</option>)}
        </select>
      </label>
      <div className="pr-block">
        <span className="pr-label">Lineup</span>
        <div className="pr-period" role="group" aria-label="Lineup">
          {LINEUPS.map((option) => (
            <button key={option.value} type="button" className={`pr-period-btn${filters.lineup === option.value ? ' pr-period-on' : ''}`}
              aria-pressed={filters.lineup === option.value} onClick={() => setLineup(option.value)}>
              {option.label}
            </button>
          ))}
        </div>
      </div>
      {active && <button type="button" className="pr-reset" onClick={() => onChange(NO_FILTERS)}>Clear filters</button>}
    </div>
  );
}
