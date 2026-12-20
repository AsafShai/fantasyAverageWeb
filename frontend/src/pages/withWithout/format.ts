import type { WithWithoutGame } from '../../types/withWithout'

export const zText = (z: number | null) => z == null ? '—' : `${z < -0.004 ? '−' : ''}${Math.abs(z).toFixed(2)}`
export const shortDate = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
export const matchupText = (game: WithWithoutGame) => `${game.home ? 'vs' : '@'} ${game.opp}`
