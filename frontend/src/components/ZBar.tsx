/** Thin bar that grows right for a good Z and left for a bad one; zero is the centre. */
export function ZBar({ z, scale, muted = false }: { z: number; scale: number; muted?: boolean }) {
  const positive = z > 0
  const reach = Math.min(50, (Math.abs(z) / scale) * 50)
  return (
    <span className="relative mt-1 block h-1 overflow-hidden rounded-full bg-track-2/80" aria-hidden="true">
      {reach > 0 && (
        <span
          data-testid="z-bar-fill"
          className={`absolute top-0 h-full rounded-full ${positive ? 'bg-good-solid' : 'bg-bad-solid'} ${muted ? 'opacity-50' : ''}`}
          style={{ [positive ? 'left' : 'right']: '50%', width: `${reach}%` }}
        />
      )}
      <span className="absolute left-1/2 top-0 h-full w-px -translate-x-1/2 bg-mark" />
    </span>
  )
}
