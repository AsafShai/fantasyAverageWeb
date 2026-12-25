import { arrowKeys } from './arrowKeys'

/** `onKeyDown` of a `role="radiogroup"` made of buttons: the arrows move the choice, as in native radio buttons. */
export const radioKeys = arrowKeys({ items: '[role="radio"]', pick: true })

/** What each of its buttons needs. Tab stops once, at the chosen one; one is always chosen. */
export const radioProps = (checked: boolean) => ({ role: 'radio', 'aria-checked': checked, tabIndex: checked ? 0 : -1 } as const)
