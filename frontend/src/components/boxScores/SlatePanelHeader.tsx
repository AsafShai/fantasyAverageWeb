import type { ReactNode } from 'react'
import './boxScoreSections.css'

export default function SlatePanelHeader({ title, icon, description, open, onToggle, contentId, spoiler, action }: {
  title: string
  icon: 'players' | 'rank'
  description?: string
  open: boolean
  onToggle: () => void
  contentId: string
  spoiler?: boolean
  action?: ReactNode
}) {
  const warning = spoiler && !open ? 'Contains spoilers' : undefined
  return (
    <div className="bxs-panel-head">
      <h2 className="bxs-panel-heading">
        <button
          type="button"
          className="bxs-disclosure"
          aria-label={[title, description, warning].filter(Boolean).join(' · ')}
          aria-expanded={open}
          aria-controls={contentId}
          onClick={onToggle}
        >
          <span className="bxs-panel-icon" aria-hidden="true">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
              {icon === 'rank'
                ? <path d="M3 19h18M5 19v-6h5v6m0 0V6h5v13m0 0v-9h4v9" />
                : <><circle cx="10" cy="8" r="3" /><path d="M4 19v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2m1-14a3 3 0 0 1 0 6m1 3a3 3 0 0 1 2 3v2" /></>}
            </svg>
          </span>
          <span className="bxs-panel-label">
            <span className="bxs-panel-title">{title}</span>
            {description && <span className="bxs-panel-description">{description}</span>}
            {warning && <span className="bxs-spoiler">{warning}</span>}
          </span>
          <svg className="bxs-chevron" aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="m4 6 4 4 4-4" />
          </svg>
        </button>
      </h2>
      {action && <div className="bxs-head-action">{action}</div>}
    </div>
  )
}
