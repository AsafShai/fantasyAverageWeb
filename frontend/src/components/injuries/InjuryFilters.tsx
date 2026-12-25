import { useId, useRef, useState } from 'react';
import { useInjuryTeamAbbr } from './injuryVisualHooks';
import { InjuryTeamLogo } from './injuryVisuals';
import { ClearableSelectButton, TextInput, useClickAway, useOpenFocus, Checkbox } from '../../ui'

interface Filters {
  search: string;
  teams: string[];
  statuses: string[];
}

interface Props {
  filters: Filters;
  onChange: (filters: Filters) => void;
  teams: string[];
  teamsDisabled?: boolean;
  teamsPlaceholder?: string;
}

// The last two are ESPN's statuses, for players today's NBA report does not cover.
const STATUSES = ['Out', 'Questionable', 'Doubtful', 'Probable', 'Available', 'Day-To-Day', 'Suspended'];

function MultiSelectDropdown({
  name,
  options,
  selected,
  placeholder,
  onChange,
  disabled = false,
  emptyMessage,
  optionLogo,
}: {
  /** "statuses": names the list and the ✕. */
  name: string;
  options: string[];
  selected: string[];
  placeholder: string;
  onChange: (values: string[]) => void;
  disabled?: boolean;
  emptyMessage?: string;
  /** When set, shows a logo beside each option (team filter). */
  optionLogo?: (value: string) => string | null;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const listId = useId();

  useClickAway(ref, () => setOpen(false), { open });
  useOpenFocus(menu, open);

  const toggle = (value: string) => {
    if (selected.includes(value)) {
      onChange(selected.filter(v => v !== value));
    } else {
      onChange([...selected, value]);
    }
  };

  const label = selected.length === 0
    ? placeholder
    : selected.length === 1
      ? selected[0]
      : `${selected.length} selected`;

  const isTeamPicker = Boolean(optionLogo);

  return (
    <div className="relative" ref={ref}>
      <ClearableSelectButton
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClear={selected.length > 0 ? () => onChange([]) : undefined}
        clearLabel={`Clear ${name}`}
        clearClassName="text-focus hover:text-accent ml-1"
        caret={
          <svg aria-hidden="true" className={`w-4 h-4 text-faint transition-transform ${open ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
        }
        active={selected.length > 0}
        disabled={disabled}
        title={disabled ? 'Loading team list…' : undefined}
        onClick={() => !disabled && setOpen(o => !o)}
        className={`gap-2 rounded-md px-3 py-2 ${selected.length > 0 ? 'text-link-strong' : 'text-ink-4'} ${isTeamPicker ? 'whitespace-nowrap' : ''}`}
      >
        <span className={optionLogo ? 'inline-flex min-w-0 items-center gap-2' : undefined}>
          {selected.length === 1 && optionLogo ? (
            <>
              <InjuryTeamLogo abbr={optionLogo(selected[0])} />
              <span>{selected[0]}</span>
            </>
          ) : (
            <span>{label}</span>
          )}
        </span>
      </ClearableSelectButton>

      {open && !disabled && (
        <div
          ref={menu}
          id={listId}
          role="group"
          aria-label={name}
          tabIndex={-1}
          className={`absolute z-20 outline-none mt-1 left-0 bg-surface border border-line rounded-md shadow-lg max-h-60 overflow-y-auto ${
            isTeamPicker ? 'w-max min-w-full' : 'w-48'
          }`}
        >
          {options.length === 0 && emptyMessage ? (
            <p className="px-3 py-2 text-sm text-muted">{emptyMessage}</p>
          ) : null}
          {options.map(opt => (
            <label
              key={opt}
              className="flex items-center gap-2 px-3 py-2 text-sm text-ink-3 hover:bg-row-blue cursor-pointer"
            >
              <Checkbox
                checked={selected.includes(opt)}
                onChange={() => toggle(opt)}
                className="accent-focus"
              />
              <span className={optionLogo ? 'inline-flex min-w-0 items-center gap-2' : undefined}>
                {optionLogo ? <InjuryTeamLogo abbr={optionLogo(opt)} /> : null}
                <span className={isTeamPicker ? 'whitespace-nowrap' : 'truncate'}>{opt}</span>
              </span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

export default function InjuryFilters({
  filters,
  onChange,
  teams,
  teamsDisabled = false,
  teamsPlaceholder = 'All Teams',
}: Props) {
  const teamAbbr = useInjuryTeamAbbr();
  return (
    <div className="flex flex-wrap gap-3 items-center">
      <TextInput
        type="text"
        aria-label="Search player"
        placeholder="Search player..."
        value={filters.search}
        onChange={e => onChange({ ...filters, search: e.target.value })}
        className="px-3 py-2 w-full sm:w-48"
      />

      <MultiSelectDropdown
        name="statuses"
        options={STATUSES}
        selected={filters.statuses}
        placeholder="All Statuses"
        onChange={statuses => onChange({ ...filters, statuses })}
      />

      <MultiSelectDropdown
        name="teams"
        options={teams}
        selected={filters.teams}
        placeholder={teamsPlaceholder}
        disabled={teamsDisabled}
        emptyMessage="No teams in this view"
        optionLogo={teamAbbr}
        onChange={selectedTeams => onChange({ ...filters, teams: selectedTeams })}
      />
    </div>
  );
}
