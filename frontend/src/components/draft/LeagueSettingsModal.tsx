import { useState } from 'react'
import { clampLeagueSettings, type LeagueBoardSettings } from '../../utils/adp'
import LeagueSettingsFields from './LeagueSettingsFields'
import { Heading, Button, Dialog } from '../../ui'

export default function LeagueSettingsModal({
  settings,
  onConfirm,
  onClose,
}: {
  settings: LeagueBoardSettings
  onConfirm: (next: LeagueBoardSettings) => void
  onClose: () => void
}) {
  const [draft, setDraft] = useState(() => clampLeagueSettings(settings))

  return (
    <Dialog onClose={onClose} labelledBy="league-settings-title">
      <Heading size="card" id="league-settings-title">
        League settings
      </Heading>
      <p className="text-sm text-muted mt-1">
        These change how the draft board is laid out. Picks stay sorted by Blend ADP.
      </p>
      <div className="mt-5">
        <LeagueSettingsFields value={draft} onChange={setDraft} />
      </div>
      <div className="mt-6 flex justify-end gap-2">
        <Button onClick={onClose} className="py-2">
          Cancel
        </Button>
        <Button variant="primary"
          onClick={() => onConfirm(clampLeagueSettings(draft))}
          size="md"
        >
          Save
        </Button>
      </div>
    </Dialog>
  )
}
