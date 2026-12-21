import { enumParam, type UrlSchema } from '../hooks/useUrlState'

export type PlayerTab = 'stats' | 'games' | 'history' | 'shooting'
export const PLAYER_TABS: readonly PlayerTab[] = ['stats', 'games', 'history', 'shooting']

export const PLAYER_TAB_OPTIONS: { value: PlayerTab; label: string }[] = [
  { value: 'stats', label: 'Stats' },
  { value: 'games', label: 'Games' },
  { value: 'history', label: 'Fantasy' },
  { value: 'shooting', label: 'Shooting' },
]

export const PLAYER_PROFILE_URL_SCHEMA: UrlSchema<{ tab: PlayerTab }> = {
  tab: enumParam<PlayerTab>(PLAYER_TABS, 'stats'),
}

/** What the shared time frame drives on a tab, shown after "Time frame ·". */
export const timeFrameScope = (tab: PlayerTab): string =>
  tab === 'shooting' ? 'Shooting, compared to last season' : 'Fantasy Value, Stats and Trends'

/** What the category weights panel on the profile says follows it. */
export const WEIGHTS_NOTE = 'Same sliders as Player Rankings, saved together. The overall rank and Z-score follow them; each category keeps its own Z. Set a category to 0 to punt it.'
