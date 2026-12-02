import type { PlayerDossier } from './playerDossierPayload'

/** Short caption that rides with the image in the share sheet and "Copy message". */
export function playerShareMessage(dossier: Pick<PlayerDossier, 'name' | 'heroRank' | 'heroZ' | 'rosterLabel'>, url: string): string {
  const lines = [`${dossier.name} ${dossier.heroRank} · Z ${dossier.heroZ}`]
  if (dossier.rosterLabel) lines.push(dossier.rosterLabel)
  lines.push(url)
  return lines.join('\n')
}

export function playerShareUrl(playerId: string): string {
  return `${window.location.origin}/player/${playerId}`
}
