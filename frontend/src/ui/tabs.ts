import { arrowKeys } from './arrowKeys'

/** `onKeyDown` of a `role="tablist"`: the arrows move between the tabs and open them. */
export const tabKeys = arrowKeys({ items: '[role="tab"]', pick: true })

/** What a tab needs besides its look. `id` names the set (from `useId`), `key` this tab. */
export const tabProps = (id: string, key: string, selected: boolean) => ({
  role: 'tab',
  id: `${id}-tab-${key}`,
  'aria-selected': selected,
  'aria-controls': `${id}-panel`,
  // Tab stops once, at the open tab; the arrows do the rest.
  tabIndex: selected ? 0 : -1,
} as const)

/** The content under the tabs; `key` is the open one. */
export const tabPanelProps = (id: string, key: string) => ({
  role: 'tabpanel',
  id: `${id}-panel`,
  'aria-labelledby': `${id}-tab-${key}`,
} as const)
