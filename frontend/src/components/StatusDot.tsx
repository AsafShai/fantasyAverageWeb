const COLOUR = { green: 'bg-success-solid', amber: 'bg-warning-solid', red: 'bg-danger-solid' } as const

/** How sure a projection is that the player plays. */
export function StatusDot({ status, reason }: { status: keyof typeof COLOUR; reason?: string }) {
  return <span className={`inline-block w-2.5 h-2.5 rounded-full ${COLOUR[status]}`} title={reason || undefined} role={reason ? 'img' : undefined} aria-label={reason || undefined} />
}
