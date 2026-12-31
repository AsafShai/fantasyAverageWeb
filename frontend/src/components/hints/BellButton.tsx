import './hints.css'

interface BellButtonProps {
  count?: number
  open: boolean
  onClick: () => void
  className: string
}

export function BellButton({ count = 0, open, onClick, className }: BellButtonProps) {
  return (
    <button
      type="button"
      className={className}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-label={count > 0 ? `Manager hints, ${count} new` : 'Manager hints'}
      title="Manager hints"
      onClick={onClick}
    >
      <span className="mgr-bell">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 9.5a6 6 0 0 1 12 0c0 5 2 6.5 2 6.5H4s2-1.5 2-6.5zM10 19.5a2.2 2.2 0 0 0 4 0" />
        </svg>
        {count > 0 && <b aria-hidden="true">{count}</b>}
      </span>
    </button>
  )
}
