import { createContext, useContext } from 'react'

export interface SettingsOverlayValue {
  open: boolean
  show: () => void
  hide: () => void
}

export const SettingsOverlayContext = createContext<SettingsOverlayValue | null>(null)

export function useSettingsOverlay() {
  return useContext(SettingsOverlayContext)
}
