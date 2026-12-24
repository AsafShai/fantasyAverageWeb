import { Button } from '../../ui'

/** After a won round: the auto-next countdown, if on, and the button to skip it. */
export default function NextPlayer({ countdown, onNext }: { countdown: number | null; onNext: () => void }) {
  return (
    <>
      {countdown != null && <p className="text-sm text-muted mb-2">Next in {countdown}…</p>}
      <Button variant="primary" size="md" onClick={onNext}>Next player</Button>
    </>
  )
}
