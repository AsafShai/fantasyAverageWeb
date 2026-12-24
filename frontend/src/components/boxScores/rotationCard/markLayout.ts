import { groupMarks, type FoulEvent, type MarkGroup } from '../fouls'
import type { View } from './rotationView'

/** Size and place of the marks on the Rotation timeline. */

export interface MarkLayout {
  size: number
  font: number
  charPx: number
}

export const DESKTOP_MARK: MarkLayout = { size: 16, font: 10, charPx: 6 }
export const PHONE_GAME_MARK: MarkLayout = { size: 16, font: 10, charPx: 6 }
export const PHONE_PERIOD_MARK: MarkLayout = { size: 18, font: 11, charPx: 6.6 }

/** Markers for one row in this view, grouped for the track's width. */
export function rowMarks(events: FoulEvent[], numbered: boolean, view: View, width: number, layout: MarkLayout): MarkGroup[] {
  const inView = events.filter(event => event.t >= view.w0 && event.t <= view.w1)
  return groupMarks(inView, { w0: view.w0, span: view.w1 - view.w0, width, charPx: layout.charPx, minPx: layout.size, numbered })
}
