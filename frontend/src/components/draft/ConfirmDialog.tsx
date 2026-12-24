import { useEffect, useRef } from 'react'
import { Heading, Button, Dialog } from '../../ui'

export default function ConfirmDialog({
  title,
  message,
  confirmLabel,
  cancelLabel = 'Cancel',
  onConfirm,
  onCancel,
}: {
  title: string
  message: string
  confirmLabel: string
  cancelLabel?: string
  onConfirm: () => void
  onCancel: () => void
}) {
  const confirmRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    confirmRef.current?.focus()
  }, [])

  return (
    <Dialog onClose={onCancel} labelledBy="confirm-dialog-title" size="sm" layerClassName="z-[70]" className="rounded-t-xl border-0 p-4 sm:p-5">
      <Heading size="base" id="confirm-dialog-title">
        {title}
      </Heading>
      <p className="mt-1.5 text-sm text-ink-4">{message}</p>
      <div className="mt-4 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
        <Button size="touch" onClick={onCancel} className="px-4">
          {cancelLabel}
        </Button>
        <Button
          variant="danger"
          size="touch"
          ref={confirmRef}
          onClick={onConfirm}
          className="px-4 font-bold"
        >
          {confirmLabel}
        </Button>
      </div>
    </Dialog>
  )
}
