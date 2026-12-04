/** "+1.23" / "−0.40" with a true minus sign, as the mockups print z-scores and gaps. */
export function signed(v: number, decimals = 2): string {
  return `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(decimals)}`
}
