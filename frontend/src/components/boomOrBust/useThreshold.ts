import { useState } from 'react';

/** The remembered score a boom or a bust has to pass. */

// 1.7 is already a clearly good/bad night; past 3 almost nobody is left.
// The page opens on a round 2 either way, the bar the daily recap uses, a
// little under the server's own verdict (boom 2.1, bust 2.2). The score is
// ranked onto a symmetric bell curve, so both sides share the range. A stored
// value outside it (from an older range) is ignored and the default takes over.
export const SLIDER_MIN = 1.7;

export const SLIDER_MAX = 3;
export const SLIDER_STEP = 0.1;
const DEFAULT_BAR = { good: 2, bad: 2 } as const;
export const SCORE_LABEL = { good: 'boom score ≥', bad: 'bust score ≤ −' } as const;

// v2: the score's scale changed (Oct 2026), so a value chosen on the old one
// (still inside the new range, e.g. 1.8) would quietly override the new
// defaults; the old keys are dropped instead.
const STORAGE_KEYS = { good: 'boomOrBust.v2.goodThreshold', bad: 'boomOrBust.v2.badThreshold' } as const;

const LEGACY_STORAGE_KEYS = { good: 'boomOrBust.goodThreshold', bad: 'boomOrBust.badThreshold' } as const;

function readStoredThreshold(kind: 'good' | 'bad'): number | null {
  try {
    localStorage.removeItem(LEGACY_STORAGE_KEYS[kind]);
    const raw = localStorage.getItem(STORAGE_KEYS[kind]);
    if (raw === null) return null;
    const n = Number(raw);
    return Number.isFinite(n) && n >= SLIDER_MIN && n <= SLIDER_MAX ? n : null;
  } catch {
    return null;
  }
}

function writeStoredThreshold(kind: 'good' | 'bad', value: number | null): void {
  try {
    if (value === null) localStorage.removeItem(STORAGE_KEYS[kind]);
    else localStorage.setItem(STORAGE_KEYS[kind], value.toFixed(1));
  } catch {
    /* storage unavailable (private window, blocked site data) — the slider still works for this view */
  }
}

/** Per-viewer threshold: a stored value wins over the page default; Reset clears it. */
export function useThreshold(kind: 'good' | 'bad', serverDefault: number = DEFAULT_BAR[kind]) {
  const [override, setOverride] = useState<number | null>(() => readStoredThreshold(kind));
  const value = override ?? serverDefault;
  const set = (v: number) => {
    setOverride(v);
    writeStoredThreshold(kind, v);
  };
  const reset = () => {
    setOverride(null);
    writeStoredThreshold(kind, null);
  };
  return { value, set, reset, isDefault: override === null || Math.abs(override - serverDefault) < 1e-9 };
}

export type Threshold = ReturnType<typeof useThreshold>;
