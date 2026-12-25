import type { TeamB2bRestPlayer, B2bSetSummary } from '../../types/api'

/** A player's back-to-backs as a row of small squares, with a tip for each. */

/** Tiles use the team's B2B sequence #, not 1…n within the player's row. */
export function playerB2bSets(row: TeamB2bRestPlayer): B2bSetSummary[] {
  if (row.b2b_sets?.length) {
    return row.b2b_sets
  }
  const pattern = row.b2b_pattern ?? []
  const teamIdx = row.b2b_team_indices ?? []
  return pattern.map((split, i) => ({
    split,
    b2b_index: teamIdx[i] ?? i + 1,
    legs: [],
  }))
}
