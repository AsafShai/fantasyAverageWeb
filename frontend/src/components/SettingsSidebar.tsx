import Settings from '../pages/Settings'
import { Dialog } from '../ui'

/** Desktop settings: a panel on the right, over the page that was already open. */
export function SettingsSidebar({ onClose }: { onClose: () => void }) {
  return (
    <Dialog look="sidebar" labelledBy="settings-title" onClose={onClose} layerClassName="z-30">
      <Settings onClose={onClose} />
    </Dialog>
  )
}
