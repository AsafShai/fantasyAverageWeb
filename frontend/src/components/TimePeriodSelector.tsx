import React, { useEffect, useRef, useState } from 'react';
import { useGetLeagueSummaryQuery } from '../store/api/fantasyApi';
import DateRangePicker from './DateRangePicker';
import type { CustomDateRange, TimePeriod } from '../types/api';
import { Toggle, useClickAway } from '../ui'

interface TimePeriodSelectorProps {
  value: TimePeriod;
  onChange: (period: TimePeriod) => void;
  customRange?: CustomDateRange | null;
  onCustomRangeChange?: (range: CustomDateRange | null) => void;
  allowCustom?: boolean;
  /** A single scored night, between Full Season and Last 7 Days. */
  showLastNight?: boolean;
  /** Plain: no emoji and no light track. Other pages keep the default chips. */
  appearance?: 'default' | 'plain';
  /** Float the calendar under the Custom button and close it on an outside click. */
  popover?: boolean;
}

const formatRangeLabel = (range: CustomDateRange) => {
  const fmt = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return `${fmt(range.start)} – ${fmt(range.end)}`;
};

interface PeriodButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  plain: boolean
  on: boolean
}

function PeriodButton({ plain, on, className = '', ...rest }: PeriodButtonProps) {
  if (plain) return <button type="button" aria-pressed={on} className={`pr-period-btn${on ? ' pr-period-on' : ''}`} {...rest} />
  return (
    <Toggle
      look="tray"
      on={on}
      className={`px-3 py-1.5 text-center text-xs font-medium whitespace-nowrap ${on ? 'text-accent' : 'text-ink-4'} ${className}`}
      {...rest}
    />
  )
}

const TimePeriodSelector: React.FC<TimePeriodSelectorProps> = ({
  value,
  onChange,
  customRange = null,
  onCustomRangeChange,
  allowCustom = true,
  showLastNight = false,
  appearance = 'default',
  popover = false,
}) => {
  const plain = appearance === 'plain';
  const showCustom = allowCustom;
  const { data: summary } = useGetLeagueSummaryQuery(undefined, { skip: !showCustom });
  const [panelOpen, setPanelOpen] = useState(false);
  const prevPeriodRef = useRef<TimePeriod>(value === 'custom' ? 'season' : value);
  const anchorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (value !== 'custom') prevPeriodRef.current = value;
  }, [value]);

  useClickAway(anchorRef, () => setPanelOpen(false), { open: popover && panelOpen });

  const periods: { value: TimePeriod; label: string; shortLabel: string; emoji: string }[] = [
    { value: 'season', label: 'Full Season', shortLabel: 'Season', emoji: '📅' },
    ...(showLastNight
      ? [{ value: 'last_night' as const, label: 'Last night', shortLabel: 'Night', emoji: '🌙' }]
      : []),
    { value: 'last_7', label: 'Last 7 Days', shortLabel: 'L7', emoji: '🔥' },
    { value: 'last_15', label: 'Last 15 Days', shortLabel: 'L15', emoji: '📊' },
    { value: 'last_30', label: 'Last 30 Days', shortLabel: 'L30', emoji: '📈' },
  ];

  const handleApply = (range: CustomDateRange) => {
    onCustomRangeChange?.(range);
    onChange('custom');
    setPanelOpen(false);
  };

  const handleClearChip = () => {
    onCustomRangeChange?.(null);
    onChange(prevPeriodRef.current);
    setPanelOpen(false);
  };

  const customButton = (
    <PeriodButton
      plain={plain}
      on={value === 'custom'}
      onClick={() => setPanelOpen((o) => !o)}
      aria-expanded={panelOpen}
      className={`col-span-2 border border-dashed sm:col-span-1 ${value === 'custom' ? 'border-focus' : 'border-line-dash'}`}
    >
      <span className={plain ? undefined : 'mr-1'} aria-hidden="true">📆</span>
      Custom
    </PeriodButton>
  );

  const rangeChip = showCustom && value === 'custom' && customRange && !panelOpen ? (
    <div className={`${popover ? 'absolute left-0 top-full z-40' : ''} mt-2 inline-flex items-center gap-1 px-2 py-1 rounded-md bg-tint-blue text-xs text-link-strong border border-line-blue`}>
      {formatRangeLabel(customRange)}
      <button
        onClick={handleClearChip}
        aria-label="Clear custom range"
        className="ml-1 text-focus hover:text-on-chip-blue font-semibold"
      >
        ✕
      </button>
    </div>
  ) : null;

  const picker = showCustom && panelOpen ? (
    popover ? (
      <div className="absolute left-0 top-full z-40">
        <DateRangePicker
          seasonStart={summary?.season_start}
          initialStart={customRange?.start ?? ''}
          initialEnd={customRange?.end ?? ''}
          onApply={handleApply}
        />
      </div>
    ) : (
      <DateRangePicker
        seasonStart={summary?.season_start}
        initialStart={customRange?.start ?? ''}
        initialEnd={customRange?.end ?? ''}
        onApply={handleApply}
      />
    )
  ) : null;

  return (
    <div className={plain ? 'pr-period-root' : 'mb-0 w-full sm:w-auto'}>
      <div className={plain ? 'pr-period' : 'ui-tray grid w-full grid-cols-2 gap-1.5 sm:flex sm:w-auto sm:flex-wrap'}>
        {periods.map((period) => (
          <PeriodButton
            key={period.value}
            plain={plain}
            on={value === period.value}
            onClick={() => onChange(period.value)}
          >
            <span className={plain ? undefined : 'mr-1'} aria-hidden="true">{period.emoji}</span>
            {plain ? period.label : (
              <>
                <span className="sm:hidden">{period.shortLabel}</span>
                <span className="hidden sm:inline">{period.label}</span>
              </>
            )}
          </PeriodButton>
        ))}
        {showCustom && (
          popover ? (
            <div ref={anchorRef} className="relative">
              {customButton}
              {rangeChip}
              {picker}
            </div>
          ) : customButton
        )}
      </div>

      {!popover && rangeChip}
      {!popover && picker}
    </div>
  );
};

export default TimePeriodSelector;
