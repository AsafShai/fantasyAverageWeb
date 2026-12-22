import { usePhoneViewport } from '../../mobile/flag'
import { PlayerZBreakdownButton } from '../boxScores/ZScoreBreakdown'
import { formatNightZ, type NightPlayerRow, type NightWeights } from './fantasyNight'

/** A player's Night Z, opening the category breakdown behind it. */
export function NightZ({ row, weights }: { row: NightPlayerRow; weights?: NightWeights }) {
  const phone = usePhoneViewport()
  return (
    <PlayerZBreakdownButton
      z={row.z}
      displayZ={formatNightZ(row.z)}
      name={row.line.name}
      playerId={row.line.player_id}
      live={row.line.game_status === 'live'}
      explanation={row.explanation}
      weights={weights}
      sheetOnPhone={phone}
    />
  )
}
