import type { SyntheticEvent } from 'react'

function hideImg(e: SyntheticEvent<HTMLImageElement>) {
  e.currentTarget.style.visibility = 'hidden'
}

export function InjuryTeamLogo({ src, className = '' }: { src: string | null; className?: string }) {
  if (!src) return null
  return (
    <img
      src={src}
      alt=""
      width={22}
      height={22}
      loading="lazy"
      className={`inj-visual inj-visual--team ${className}`.trim()}
      onError={hideImg}
    />
  )
}