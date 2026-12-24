import type { SurpriseRow } from '../../types/api';

/** RTK reports a JSON 404 as `status: 404`, a plain-text one as PARSING_ERROR with `originalStatus: 404`. */
export function isNotFound(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const e = error as { status?: unknown; originalStatus?: unknown };
  return e.status === 404 || e.originalStatus === 404;
}

/** The rows past the slider: at or above it for booms, at or below minus it for busts. */
export function shownRows(rows: SurpriseRow[], kind: 'good' | 'bad', threshold: number): SurpriseRow[] {
  return kind === 'good' ? rows.filter((r) => r.score >= threshold) : rows.filter((r) => r.score <= -threshold);
}
