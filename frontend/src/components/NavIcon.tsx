import { useId } from 'react'

/** The nav icon for Fantasy Night: a basketball crescent moon. */
export const FANTASY_NIGHT_ICON = 'svg:fantasy-night'

function BasketballMoon() {
  const id = useId()
  return (
    <svg viewBox="0 0 128 128" width="1em" height="1em" className="inline-block align-[-0.125em]" aria-hidden="true">
      <defs>
        <radialGradient id={`${id}-ball`} cx=".35" cy=".3" r=".85">
          <stop offset="0" stopColor="#ffa45c" />
          <stop offset=".6" stopColor="#f26b1d" />
          <stop offset="1" stopColor="#b9470c" />
        </radialGradient>
        <mask id={`${id}-cut`}>
          <rect width="128" height="128" fill="#fff" />
          <circle cx="92" cy="44" r="50" fill="#000" />
        </mask>
      </defs>
      <g mask={`url(#${id}-cut)`}>
        <circle cx="64" cy="64" r="54" fill={`url(#${id}-ball)`} />
        <g fill="none" stroke="#6b2606" strokeWidth="3.2" strokeLinecap="round">
          <path d="M10 64h108M64 10v108" />
          <path d="M27 26q24 38 0 76M101 26q-24 38 0 76" />
        </g>
      </g>
    </svg>
  )
}

/** A nav icon: an emoji, or one of the site's own drawn icons. */
export function NavIcon({ icon }: { icon: string }) {
  if (icon === FANTASY_NIGHT_ICON) return <BasketballMoon />
  return <>{icon}</>
}
