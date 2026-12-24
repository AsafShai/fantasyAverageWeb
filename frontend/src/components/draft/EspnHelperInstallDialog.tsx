import { Heading, Button, Dialog } from '../../ui'

type EspnHelperInstallDialogProps = {
  onClose: () => void
  onRetry: () => void
}

export default function EspnHelperInstallDialog({ onClose, onRetry }: EspnHelperInstallDialogProps) {
  return (
    <Dialog onClose={onClose} labelledBy="espn-helper-install-title" size="lg" layerClassName="z-[60]">
      <Heading size="card" id="espn-helper-install-title">
        Chrome helper not installed
      </Heading>
      <p className="text-sm text-muted mt-2">
        Apply on ESPN needs a small Chrome extension. You should have a zip of the built helper. Chrome on a computer
        only — this will not work in Safari, Firefox, or on a phone.
      </p>
      <ol className="mt-3 space-y-2 text-sm text-ink-3 list-decimal pl-5">
        <li>Unzip the file you were sent. Open the folder until you see <code className="text-xs">manifest.json</code>.</li>
        <li>
          In Chrome, type <code className="text-xs">chrome://extensions</code> in the address bar and press Enter.
        </li>
        <li>Turn on <span className="font-semibold">Developer mode</span> (top right).</li>
        <li>
          Click <span className="font-semibold">Load unpacked</span> and choose that unzipped folder (the one with{' '}
          <code className="text-xs">manifest.json</code>).
        </li>
        <li>Reload this page, then click Apply on ESPN again.</li>
      </ol>
      <p className="text-xs text-muted mt-3">
        After it connects: open ESPN Edit Draft Strategy, click Apply order in the helper, then click Save Rankings on
        ESPN yourself.
      </p>
      <div className="mt-4 flex justify-end gap-2">
        <Button onClick={onClose} className="py-2.5 flex-1 sm:flex-none sm:py-1.5">
          Close
        </Button>
        <Button variant="primary" onClick={onRetry} size="md" className="flex-1 sm:flex-none py-2.5 sm:py-1.5">
          I loaded it — try again
        </Button>
      </div>
    </Dialog>
  )
}
