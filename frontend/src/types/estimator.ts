import type { components } from './generated/api'

type Schemas = components['schemas']

export type TeamPrediction = Schemas['TeamPrediction']
export type TeamRanking = Schemas['TeamRanking']
export type TeamRankProbability = Schemas['TeamRankProbability']
export type EstimatorResults = Schemas['EstimatorResults']
