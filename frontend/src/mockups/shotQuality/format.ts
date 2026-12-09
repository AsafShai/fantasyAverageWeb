/** "+1.23" / "−0.40" with a true minus sign, as the mockups print z-scores and gaps. */
export function signed(v: number, decimals = 2): string {
  return `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(decimals)}`
}

/** Plain-words reading of the luck test (|σ| ≥ 1.5 is outside the normal range). */
export function verdict(sigma: number): string {
  if (sigma <= -1.5) return 'Unusually cold'
  if (sigma >= 1.5) return 'Unusually hot'
  return 'Normal ups and downs'
}

/** Luck test: how many standard deviations the season % sits from the Baseline for this many attempts. */
export function luckSigma(seasonPct: number, basePct: number, att: number): number {
  const b = basePct / 100
  return (seasonPct / 100 - b) / Math.sqrt((b * (1 - b)) / att)
}
