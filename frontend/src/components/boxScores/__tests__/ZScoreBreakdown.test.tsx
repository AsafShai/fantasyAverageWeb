import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/helpers'
import LinesOfTheNight from '../LinesOfTheNight'
import { ZScoreButton } from '../ZScoreBreakdown'
import { explainGameLine, slatePlayerValues, slateReferencePool } from '../slateValues'
import { signedZ } from '../linesOfTheNightFormat'
import type { SlateLine, SlatePlayerValue, SlateValues } from '../../../types/boxScore'
import type { Player } from '../../../types/api'

vi.mock('html-to-image', () => ({ toBlob: vi.fn(async () => new Blob(['png'], { type: 'image/png' })) }))

function line(stats: Record<string, number>): SlateLine {
  return {
    on_court: false, usg: '', oreb: '', dreb: '', pf: '', plus_minus: '',
    player_id: '7', name: 'Cam Spencer', position: 'G', team_abbr: 'MEM', team_logo: '', opponent_abbr: 'UTA',
    is_home: true, game_id: '1', game_status: 'live', min: '32', pts: '28', reb: '4', ast: '5',
    stl: '1', blk: '0', tov: '1', fg: '11-20', fg3: '3-8', ft: '3-3', stats,
    fantasy_team: null, fantasy_team_name: null, lineup_slot: null, started: true,
  }
}

function seasonPlayer(name: string, pts: number, to: number, fg: number): Player {
  const gp = 10
  return {
    player_name: name, pro_team: 'BOS', positions: ['G'], team_id: 1, status: 'FREEAGENT', player_id: null,
    stats: {
      pts: pts * gp, reb: 0, ast: 0, stl: 0, blk: 0, fgm: fg * 10 * gp, fga: 10 * gp, ftm: 0, fta: 0,
      fg_percentage: fg, ft_percentage: 0, three_pm: 0, minutes: 30 * gp, gp,
      stats: { PTS: pts * gp, TO: to * gp, 'FG%': fg },
    },
  }
}

describe('z-score breakdown', () => {
  it('opens the category rows, and their average is the z that was clicked', async () => {
    const user = userEvent.setup()
    const stats = { MIN: 32, PTS: 28, TO: 1, 'FG%': 0.55, FGM: 11, FGA: 20 }
    const night: SlateValues = {
      fantasy_players: {},
      date: '2026-12-08', complete: false, games_counted: 1,
      categories: ['PTS', 'TO', 'FG%'], reverse_categories: ['TO'], players: [line(stats)],
    }
    const season = [seasonPlayer('A', 20, 4, 0.4), seasonPlayer('B', 10, 2, 0.5)]
    const ranked = slatePlayerValues(night, season)[0]
    const pool = slateReferencePool(night, season)
    const explained = explainGameLine(stats, pool, night.categories, night.reverse_categories)
    const player: SlatePlayerValue = { ...night.players[0], z: ranked.z }

    renderWithProviders(
      <LinesOfTheNight
        players={[player]}
        spoilerGuard={false}
        inProgress
        dateLabel="Tuesday, Dec 8"
        games={1}
        zSource={{ pool, categories: night.categories, reverseCategories: night.reverse_categories }}
      />,
    )

    await user.click(screen.getByRole('button', { name: /Lines of the night/ }))
    const zButton = screen.getByRole('button', { name: /Cam Spencer z-score/ })
    expect(zButton).toHaveTextContent(signedZ(ranked.z))
    await user.click(zButton)

    const dialog = screen.getByRole('dialog', { name: 'Cam Spencer' })
    expect(dialog.querySelector('img')).toHaveAttribute('src', expect.stringContaining('/7.png'))
    expect(dialog).toHaveTextContent('So far tonight vs the league average · equal weights')
    expect(dialog).toHaveTextContent('league avg')
    expect(dialog).toHaveTextContent('PTS')
    expect(dialog).toHaveTextContent('28')
    expect(dialog).toHaveTextContent('TO')
    expect(dialog).toHaveTextContent('FG%')
    expect(dialog).toHaveTextContent('11-20')
    expect(dialog.querySelector('ul')?.className).toContain('grid-cols-4')
    expect(dialog).toHaveTextContent(signedZ(explained!.totalZ))
    expect(signedZ(explained!.totalZ)).toBe(signedZ(ranked.z))

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Cam Spencer' })).not.toBeInTheDocument()
  })

  it('colours the z on an inner span, so the mobile button colour reset cannot hide it', () => {
    const source = { pool: [seasonPlayer('A', 20, 4, 0.4), seasonPlayer('B', 10, 2, 0.5)], categories: ['PTS'], reverseCategories: [] }
    const stats = { PTS: 20 }
    renderWithProviders(
      <>
        <ZScoreButton z={1.72} name="Up" stats={stats} source={source} />
        <ZScoreButton z={-1.83} name="Down" stats={stats} source={source} />
        <ZScoreButton z={0.2} name="Flat" stats={stats} source={source} />
      </>,
    )
    const tone = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name} z-score`) }).querySelector('span')?.className ?? ''
    expect(tone('Up')).toContain('text-good')
    expect(tone('Up')).toContain('font-semibold')
    expect(tone('Down')).toContain('text-bad')
    expect(tone('Flat')).toContain('text-ink-3')
  })
})
