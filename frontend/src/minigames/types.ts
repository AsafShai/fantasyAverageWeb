import type { components } from '../types/generated/api'

type Schemas = components['schemas']

export type MinigamePlayer = Schemas['MinigamePlayer']
export type MinigamePlayerBundle = Schemas['MinigamePlayerBundle']
export type NbaTeamOption = Schemas['NbaTeamOption']

export type GameSlug = 'hangman' | 'who-he-play-for' | 'who-am-i' | 'now-you-see-me'

export type LeaderboardRow = Schemas['MinigameLeaderboardRow']

export type WhoAmIColumnKey = keyof Schemas['WhoAmIFeedback']

export type WhoAmICellState = Schemas['WhoAmICellFeedback']['state']
export type WhoAmICellFeedback = Schemas['WhoAmICellFeedback']
export type WhoAmIGuessRow = Schemas['WhoAmIGuessRow']

export const WHO_HE_ROUND_SECONDS = 30
export const NOW_YOU_SEE_ME_ROUND_SECONDS = 60
export const WHO_AM_I_MAX_GUESSES = 8
export const HANGMAN_MAX_WRONG = 7

export const HINTS_GAMES: GameSlug[] = ['hangman', 'who-am-i']
