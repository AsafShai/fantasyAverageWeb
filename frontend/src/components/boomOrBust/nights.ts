

/** Dates of the Boom or Bust page. */

/** Parse YYYY-MM-DD as a local calendar date (no timezone shift). */
function parseDay(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function fmtDay(s: string, withWeekday: boolean): string {
  return parseDay(s).toLocaleDateString('en-US', {
    ...(withWeekday ? { weekday: 'long' } : {}),
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/** YYYY-MM-DD shifted by `days` calendar days. */
export function addDays(s: string, days: number): string {
  const d = parseDay(s);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** "Oct 15 – Oct 21, 2026" (the year once when both ends share it). */
export function fmtRange(start: string, end: string): string {
  const sameYear = start.slice(0, 4) === end.slice(0, 4);
  const left = parseDay(start).toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) });
  return `${left} – ${fmtDay(end, false)}`;
}

/** The first scored night of the season the newest night belongs to (a
 * season starts in October; August is the cut-off between two seasons).
 * `dates` is newest first. */
export function seasonStart(dates: string[]): string {
  const latest = dates[0];
  const year = Number(latest.slice(0, 4)) - (Number(latest.slice(5, 7)) < 8 ? 1 : 0);
  const inSeason = dates.filter((d) => d >= `${year}-08-01`);
  return inSeason[inSeason.length - 1] ?? latest;
}
