import { useState, type ReactNode } from 'react';
import { useMobileRedesign } from '../../mobile/flag';
import { Button, PhoneCard, PhoneButton, Heading } from '../../ui';
import { SLIDER_MIN, SLIDER_MAX, SLIDER_STEP, SCORE_LABEL, type Threshold } from './useThreshold';
import type { SurpriseRow } from '../../types/api';
import { SurpriseTable } from './SurpriseTable';

/** A card's slider. The value applies when the thumb is released, not on
 * every tick: while dragging only the label follows the thumb, so the table
 * under the pointer (and the card below it) stays put until the viewer has
 * chosen a value. Keyboard steps apply on key release, a programmatic change
 * on the next blur. `label` turns the (draft) value into the text beside it. */
function CommitSlider({
  kind, value, min, max, step, label, ariaLabel, isDefault, onChange, onReset,
}: {
  kind: 'good' | 'bad'; value: number; min: number; max: number; step: number;
  label: (v: number) => string; ariaLabel: string;
  isDefault: boolean; onChange: (v: number) => void; onReset: () => void;
}) {
  const id = `threshold-${kind}`;
  // null = no drag in progress: the thumb and label show the applied value
  // (so Reset, or a value restored from storage, shows at once).
  const [draft, setDraft] = useState<number | null>(null);
  const shown = draft ?? value;
  const commit = () => {
    if (draft !== null && draft !== value) onChange(draft);
    setDraft(null);
  };
  const accent = kind === 'good' ? 'accent-focus' : 'accent-danger-solid';
  const mobile = useMobileRedesign();
  return (
    <div className={`flex items-center gap-2 text-xs text-muted ${mobile ? 'mx-3.5' : ''}`}>
      <label htmlFor={id} className={`tabular-nums whitespace-nowrap ${mobile ? 'text-mr-muted' : ''}`} style={mobile ? { fontSize: 12.5 } : undefined}>{label(shown)}</label>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={shown}
        onChange={(e) => setDraft(Number(e.target.value))}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
        aria-label={ariaLabel}
        className={`${mobile ? 'flex-1 min-w-0' : 'w-24 sm:w-32'} ${accent}`}
      />
      {!isDefault && (
        <Button variant="link" onClick={onReset} className="text-xs">
          Reset
        </Button>
      )}
    </div>
  );
}

export function ScoreSlider({ kind, threshold }: { kind: 'good' | 'bad'; threshold: Threshold }) {
  return (
    <CommitSlider
      kind={kind}
      value={threshold.value}
      min={SLIDER_MIN}
      max={SLIDER_MAX}
      step={SLIDER_STEP}
      label={(v) => (kind === 'good' ? `${SCORE_LABEL.good} ${v.toFixed(1)}` : `${SCORE_LABEL.bad}${v.toFixed(1)}`)}
      ariaLabel={kind === 'good' ? 'Surprise threshold' : 'Disappointment threshold'}
      isDefault={threshold.isDefault}
      onChange={threshold.set}
      onReset={threshold.reset}
    />
  );
}

/** A card pages its rows five at a time, and only when there are more than
 * five; the footer is always there so a card's chrome never changes shape. */
const PAGE_SIZE = 5;

/** The Booms or the Busts, five at a time, with its slider. */
export function SurpriseCard({
  title, kind, slider, resetKey, shown, showDate = false,
}: { title: string; kind: 'good' | 'bad'; slider: ReactNode; resetKey: string; shown: SurpriseRow[]; showDate?: boolean }) {
  const [page, setPage] = useState(0);
  // A new bar or filter starts the card on its first page: a viewer on page 2
  // who raises the bar and lowers it again should not land back on page 2.
  const [pagedFor, setPagedFor] = useState(resetKey);
  if (resetKey !== pagedFor) {
    setPagedFor(resetKey);
    setPage(0);
  }
  const pages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);   // the slider can shrink the list under the viewer
  const start = current * PAGE_SIZE;
  const pageRows = shown.slice(start, start + PAGE_SIZE);
  // Over a period a row is one player's game: a performance.
  const unit = showDate ? 'performance' : 'player';
  const mobile = useMobileRedesign();
  if (mobile) {
    return (
      <PhoneCard title={<>{title} <span className="mr-meta">({shown.length})</span></>} className="overflow-hidden px-0! [&>.mr-card-head]:mx-3.5">
        {slider}
        <SurpriseTable rows={pageRows} kind={kind} startRank={start + 1} showDate={showDate} />
        <div className="mx-3.5 flex items-center justify-end gap-2">
          {pages > 1 ? (
            <>
              <span className="mr-meta">{pageRows.length === 1 ? start + 1 : `${start + 1}–${start + pageRows.length}`} of {shown.length}</span>
              <PhoneButton size="sm" onClick={() => setPage(current - 1)} disabled={current === 0} aria-label="Previous page">‹</PhoneButton>
              <PhoneButton size="sm" onClick={() => setPage(current + 1)} disabled={current >= pages - 1} aria-label="Next page">›</PhoneButton>
            </>
          ) : (
            <span className="mr-meta">{shown.length} {unit}{shown.length === 1 ? '' : 's'}</span>
          )}
        </div>
      </PhoneCard>
    );
  }
  return (
    <div className="bg-surface shadow-lg rounded-lg border border-line overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-line">
        <Heading size="card" className="font-semibold">
          {title} <span className="text-sm font-normal text-muted">({shown.length})</span>
        </Heading>
        {slider}
      </div>
      <SurpriseTable rows={pageRows} kind={kind} startRank={start + 1} showDate={showDate} />
      <div className="flex items-center justify-end gap-2 px-4 py-2 border-t border-line text-xs text-muted min-h-[2.25rem]">
        {pages > 1 ? (
          <>
            <span>{pageRows.length === 1 ? start + 1 : `${start + 1}–${start + pageRows.length}`} of {shown.length}</span>
            <Button size="xs" className="py-0.5 font-normal bg-surface" onClick={() => setPage(current - 1)} disabled={current === 0} aria-label="Previous page">‹</Button>
            <Button size="xs" className="py-0.5 font-normal bg-surface" onClick={() => setPage(current + 1)} disabled={current >= pages - 1} aria-label="Next page">›</Button>
          </>
        ) : (
          <span>{shown.length} {unit}{shown.length === 1 ? '' : 's'}</span>
        )}
      </div>
    </div>
  );
}
