import { useState } from 'react'
import { nightOwnerLabel, type NightScatter, type NightScatterRow } from './nightScatter'

const GROUP_SIZE = 3

/** ESPN's transparent cut-out, sharp at the tile's size on a dense screen. */
const photoUrl = (id: string) => `https://a.espncdn.com/combiner/i?img=/i/headshots/nba/players/full/${id}.png&w=160&h=116`

function Photo({ playerId }: { playerId: string }) {
  const [failed, setFailed] = useState(false)
  return (
    <span className="nm-tile-photo" aria-hidden="true">
      {playerId && !failed && <img src={photoUrl(playerId)} alt="" decoding="async" onError={() => setFailed(true)} />}
    </span>
  )
}

/** Both ends of the map for the picked stat and filters; a tile zooms the map to its player. */
export function NightMapTiles({ scatter, colored, onShow }: {
  scatter: NightScatter
  /** Off for minutes and usage: more is not better, so there is no best or worst. */
  colored: boolean
  onShow: (key: string) => void
}) {
  const { rows, format } = scatter
  const best = rows.slice(0, GROUP_SIZE)
  // With few players the first group fills up first, and nobody is in both.
  // Nor is anyone "worst" with the same number as one of the best.
  const worst = rows.slice(Math.max(GROUP_SIZE, rows.length - GROUP_SIZE)).reverse().filter(d => !best.some(b => b.value === d.value))
  // Three of many equals are named as such.
  const title = (word: string, group: NightScatterRow[]) => {
    const tied = rows.filter(d => d.value === group[0]?.value).length
    return tied > group.length ? `${word} · ${group.length} of ${tied} at ${format(group[0].value)}` : colored && group.length > 1 ? `${word} ${group.length}` : word
  }
  const groups = [
    { title: title(colored ? 'Best' : 'Most', best), group: best },
    { title: title(colored ? 'Worst' : 'Least', worst), group: worst },
  ].filter(({ group }) => group.length > 0)
  return (
    <div className="nm-ends">
      {groups.map(({ title, group }) => (
        <div key={title} role="group" aria-label={title} className="min-w-0">
          <h3 className="nm-ends-title">{title}</h3>
          <div className="nm-tiles">
            {group.map(d => (
              <button key={d.key} type="button" className="nm-tile" onClick={() => onShow(d.key)} aria-label={`${d.name}, ${format(d.value)}, number ${d.rank}. Show on the map`}>
                <Photo key={d.row.line.player_id} playerId={d.row.line.player_id} />
                <span className="min-w-0 flex-1">
                  <span className="nm-tile-name"><small>{d.rank}</small> {d.name.replace(/^(\S)\S* (?=\S)/, '$1. ')}</span>
                  <span className="nm-tile-sub">
                    <b className={!colored || d.z === 0 ? '' : d.z > 0 ? 'nm-good' : 'nm-bad'}>{format(d.value)}</b> {nightOwnerLabel(d.row)}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}
