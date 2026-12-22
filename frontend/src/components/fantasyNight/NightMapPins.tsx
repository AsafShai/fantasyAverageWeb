import PlayerNameLink from '../PlayerNameLink'
import { nightPlayerStatZ } from './fantasyNight'
import { metricLabel, nightLineStat, nightOwnerLabel, NIGHT_Z, type NightScatterRow } from './nightScatter'

const tone = (z: number | null) => (!z ? '' : z > 0 ? 'nm-good' : 'nm-bad')

/** The pinned players' whole box score lines, one under the other to compare; a name opens the player's page. */
export function NightMapPins({ rows, metric, onRemove }: {
  rows: NightScatterRow[]
  metric: string
  onRemove: (key: string) => void
}) {
  if (rows.length === 0) return null
  const on = (key: string) => (key === metric ? 'nm-pins-on' : undefined)
  return (
    <div className="nm-pins" tabIndex={0} role="region" aria-label="Pinned players">
      <table aria-label="Pinned players compared">
        <thead>
          <tr>
            <th scope="col">Pinned</th>
            <th scope="col" className={on(NIGHT_Z)}>Night Z</th>
            <th scope="col" className={on('minutes')}>MIN</th>
            {rows[0].row.stats.map(stat => <th key={stat.category} scope="col" className={on(stat.category)}>{stat.sub ? nightLineStat(stat).label : metricLabel(stat.category)}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ key, name, row }) => (
            <tr key={key}>
              <th scope="row">
                <div className="nm-pins-who">
                  <button type="button" className="nm-pins-off" aria-label={`Unpin ${name}`} onClick={() => onRemove(key)}>×</button>
                  <div><PlayerNameLink playerId={row.line.player_id} name={name} /><small>{nightOwnerLabel(row)}</small></div>
                </div>
              </th>
              <td className={tone(row.z)}>{`${row.z < 0 ? '−' : '+'}${Math.abs(row.z).toFixed(2)}`}</td>
              <td>{Math.round(row.seconds / 60)}</td>
              {row.stats.map(stat => <td key={stat.category} className={tone(nightPlayerStatZ(row, stat))}>{nightLineStat(stat).value}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
