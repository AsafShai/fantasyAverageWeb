import { cleanup, render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { DailyRecap } from '../../../utils/dailyRecap'
import { DailyRecapLoadingCard, DailyRecapShareCard } from '../DailyRecapShareCard'
import { familyName, zChipStyle } from '../recapStarters'

const line = [
  { label: 'MIN', value: '36' }, { label: 'FG', value: '12-20' }, { label: '3PT', value: '4-8' },
  { label: 'FT', value: '4-4' }, { label: 'REB', value: '8' }, { label: 'AST', value: '4' },
  { label: 'STL', value: '1' }, { label: 'BLK', value: '0' }, { label: 'PTS', value: '32' },
]

const recap: DailyRecap = {
  best: {
    teamId: 'BET', name: 'Beta Squad', averageZ: 1.2,
    starters: [{ id: '1', name: 'Donovan Mitchell', z: 2.41 }, { id: '8', name: 'Second Starter', z: -0.01 }],
    categories: [{ label: 'REB', value: '+1.80' }, { label: 'PTS', value: '-0.35' }],
  },
  worst: {
    teamId: 'CEL', name: 'Cellar Dwellers', averageZ: -1.1,
    starters: [{ id: '9', name: 'Cold Night', z: -1.1 }],
    categories: [],
  },
  rise: [{ teamId: 1, name: 'Beta Squad', totalDelta: 4, rankDelta: 2, categories: [{ category: 'PTS', delta: 2 }, { category: 'REB', delta: -1 }] }],
  fall: [{ teamId: 3, name: 'Sliding', totalDelta: -3.5, rankDelta: -1, categories: [{ category: 'AST', delta: -2 }] }],
  lines: [{
    id: '1', name: 'Donovan Mitchell', nbaTeam: 'CLE', opponent: 'CHI', home: true,
    fantasyTeam: 'ABC', fantasyTeamName: 'Beta Squad', lineup: 'started', stats: line, z: 2.41,
  }, {
    id: '7', name: 'Bench Line', nbaTeam: 'DAL', opponent: 'SAS', home: false,
    fantasyTeam: 'XYZ', fantasyTeamName: 'Sliding', lineup: 'bench', stats: line, z: 1.8,
  }],
  freeAgents: [{
    id: '2', name: 'Nickeil Alexander-Walker', nbaTeam: 'ATL', opponent: 'IND', home: false,
    fantasyTeam: null, fantasyTeamName: null, lineup: null, stats: line, z: 1.2,
  }],
  started: {
    id: '3', name: 'Cold Starter', nbaTeam: 'LAL', opponent: 'BOS', home: true,
    fantasyTeam: 'ABC', fantasyTeamName: 'Beta Squad', lineup: 'started', stats: line, z: -1.84,
  },
  benched: {
    id: '4', name: 'Sat Star', nbaTeam: 'NYK', opponent: 'MIA', home: false,
    fantasyTeam: 'XYZ', fantasyTeamName: 'Sliding', lineup: 'bench', stats: line, z: 3.1,
  },
  pickup: null,
  boom: {
    shown: [{
      id: 5, name: 'Boom Guy', opponent: 'PHI', home: true, fantasyTeam: 'ABC', fantasyTeamName: 'Beta Squad',
      lineup: 'started', stats: [{ label: 'MIN', value: '36' }, { label: 'FG', value: '14-22', mark: { sign: 'good', level: 2 } }, { label: 'AST', value: '1', mark: { sign: 'bad', level: 1 } }, { label: 'PTS', value: '38', mark: { sign: 'good', level: 3 } }], score: 3.4,
    }],
    more: [{ id: 51, name: 'Sixth Man', score: 2.3 }, { id: 52, name: 'Seventh Man', score: 2.1 }],
    total: 6,
    threshold: 2,
  },
  bust: {
    shown: [{
      id: 6, name: 'Bust Guy', opponent: 'DEN', home: false, fantasyTeam: 'XYZ', fantasyTeamName: 'Sliding',
      lineup: 'bench', stats: [{ label: 'PTS', value: '2' }], score: -2.8,
    }],
    more: [],
    total: 1,
    threshold: 2,
  },
}

/** The ten sections, in poster order: five rows of two. */
function sections(): Element[] {
  const card = document.querySelector('.share-card--recap')!
  return [...card.querySelectorAll(':scope > section')].flatMap(row => [...row.children])
}

describe('DailyRecapShareCard', () => {
  it('puts the games and the teams that played under the date', () => {
    const { rerender } = render(<DailyRecapShareCard dark={false} subtitle="Nov 24, 2026" recap={recap} />)
    expect(document.querySelector('.drc-night')).toBeNull()
    expect(document.querySelector('.drc-foot')).toHaveTextContent('Averages, rankings, last 1 day')
    expect(document.querySelector('.drc-foot')).not.toHaveTextContent('teams that played')

    rerender(
      <DailyRecapShareCard
        dark={false}
        subtitle="Nov 24, 2026"
        note="3 games · 11 of 12 fantasy teams played"
        teamsLeftOut
        recap={recap}
      />,
    )
    expect(document.querySelector('.drc-night')).toHaveTextContent('3 games · 11 of 12 fantasy teams played')
    expect(document.querySelector('.drc-foot')).toHaveTextContent('Averages, rankings, last 1 day, teams that played')
  })

  it('lays the ten sections out in five pairs and shows the night', () => {
    render(
      <DailyRecapShareCard
        dark={false}
        subtitle="Nov 18, 2026"
        recap={recap}
      />,
    )

    const titles = [
      'Best team of the night', 'Worst team of the night',
      'Biggest rise', 'Biggest fall',
      'Lines of the night', 'FA of the night',
      'Worst starter performance', 'Best bench performance',
      'Boom', 'Bust',
    ]
    const tiles = sections()
    expect(tiles).toHaveLength(10)
    titles.forEach((title, index) => expect(tiles[index]).toHaveTextContent(title))
    // Drawn marks, never emoji: one per section.
    expect([...document.querySelectorAll('svg.drc-icon')].map(icon => icon.getAttribute('data-icon'))).toEqual(
      ['trophy', 'frost', 'rise', 'fall', 'flame', 'tag', 'down', 'bench', 'boom', 'bust'],
    )
    expect(document.querySelector('.drc-title')).toHaveTextContent('Fantasy Daily Recap')
    expect(screen.getByText('Nov 18, 2026')).not.toHaveClass('drc-date--long')

    const [best, worst, rise, fall, lines, freeAgents, started, benched, boom, bust] = tiles
    expect(best).toHaveTextContent('Beta Squad')
    // Under a photo, the family name.
    expect(best.querySelector('.drc-starter-name')).toHaveTextContent(/^Mitchell$/)
    expect(best.querySelector('.drc-starters img')).toHaveAttribute('src', expect.stringContaining('/1.png'))
    expect(worst.querySelector('.drc-starters img')).toHaveAttribute('src', expect.stringContaining('/9.png'))
    expect(best.querySelector('.drc-total')).toHaveTextContent('+1.20')
    expect(best).toHaveTextContent('Avg Z')
    const mitchell = best.querySelector('.drc-z')
    expect(mitchell).toHaveTextContent('+2.41')
    // The poster's green, nearly full at +2.41, with the number in ink.
    expect(mitchell).toHaveStyle({ ...zChipStyle(2.41) })
    expect(zChipStyle(2.5)).toEqual({ backgroundColor: 'rgb(74, 222, 128)', color: 'rgb(11, 17, 32)' })
    expect(zChipStyle(-2.5)).toEqual({ backgroundColor: 'rgb(239, 68, 68)', color: 'rgb(255, 255, 255)' })
    expect(zChipStyle(0)).toEqual({ backgroundColor: 'rgb(11, 17, 32)', color: 'rgb(255, 255, 255)' })
    expect(familyName('Trey Murphy III')).toBe('Murphy III')
    expect(worst.querySelector('.drc-total')).toHaveTextContent('−1.10')
    expect(worst.querySelector('.drc-starter-name')).toHaveTextContent(/^Night$/)

    expect(rise.querySelector('.drc-team')).toHaveTextContent('Beta Squad')
    expect(rise.querySelector('.drc-delta')).toHaveTextContent('+4')
    expect(rise.querySelector('.drc-places')).toHaveTextContent('up 2 places')
    expect(screen.getByText('+2')).toHaveClass('drc-up')
    expect(screen.getByText('−1')).toHaveClass('drc-down')
    expect(fall.querySelector('.drc-delta')).toHaveTextContent('−3.5')
    // A figure wider than a sign and a digit is drawn a size down.
    expect(fall.querySelector('.drc-delta')).toHaveClass('drc-delta--long')
    expect(rise.querySelector('.drc-delta')).not.toHaveClass('drc-delta--long')
    expect(fall.querySelector('.drc-places')).toHaveTextContent('down 1 place')

    // The top line gets the big tile; the rest are numbered rows.
    expect(lines.querySelector('.drc-hero')).toHaveTextContent('Donovan Mitchell')
    expect(lines.querySelector('.drc-hero')).toHaveTextContent('CLE vs CHI · Beta Squad')
    expect(lines.querySelector('.drc-hero .drc-score')).toHaveTextContent('Night Z+2.41')
    expect(lines.querySelector('.drc-row')).toHaveTextContent('Bench Line')
    expect(lines.querySelector('.drc-row .drc-n')).toHaveTextContent('2')
    expect(lines.querySelector('.drc-strip')).toHaveTextContent('MIN36FG12-20')
    expect(lines).not.toHaveTextContent('TO')
    expect(freeAgents).toHaveClass('drc-panel--paper')
    expect(freeAgents).toHaveTextContent('ATL @ IND · FA')
    expect(started.querySelector('.drc-score span')).toHaveTextContent('−1.84')
    expect(started.querySelector('.drc-score span')).toHaveClass('drc-down')
    expect(benched.querySelector('.drc-score span')).toHaveTextContent('+3.10')

    // Boom and bust: the count on the band, no threshold caption.
    expect(boom.querySelector('.drc-band-count')).toHaveTextContent('6')
    expect(boom.querySelector('.drc-band-cap')).toHaveTextContent('top 1 of')
    expect(bust.querySelector('.drc-band-count')).toHaveTextContent('1')
    expect(bust.querySelector('.drc-band-cap')).toBeNull()
    // The stats that drove the surprise wear a chip, deeper by step; the others stay plain.
    const chip = (text: string) => [...boom.querySelectorAll('.drc-mark')].find(node => node.textContent === text)
    expect(chip('38')).toHaveClass('drc-mark--good', 'drc-mark--3')
    expect(chip('14-22')).toHaveClass('drc-mark--good', 'drc-mark--2', 'drc-mark--wide')
    expect(chip('1')).toHaveClass('drc-mark--bad', 'drc-mark--1')
    expect(chip('36')).toBeUndefined()
    expect(bust.querySelector('.drc-mark')).toBeNull()
    // Past the rows shown: the rest by name and score, commas between, under the list.
    const more = boom.querySelector('.drc-more') as HTMLElement
    expect(more).not.toHaveTextContent('Also')
    expect([...more.querySelectorAll('span')].map(node => node.textContent)).toEqual(['Sixth Man +2.3,', 'Seventh Man +2.1'])
    expect(boom.querySelector('.drc-brow + .drc-more')).not.toBeNull()
    expect(bust.querySelector('.drc-more')).toBeNull()
    expect(document.body).not.toHaveTextContent('score ≥')
    expect(document.body).not.toHaveTextContent('score ≤')
    expect(boom.querySelector('.drc-score')).toHaveTextContent('Surprise+3.4')
    expect(bust.querySelector('.drc-score')).toHaveTextContent('Surprise−2.8')
    expect(boom).toHaveTextContent('14-22')
    expect(boom.querySelector('img')?.getAttribute('src')).toContain('/5.png')
    expect(bust.querySelector('img')?.getAttribute('src')).toContain('/6.png')

    // The lineup light: a dot and a word, in its own row under the team.
    expect(lines.querySelector('.drc-hero .drc-who > .drc-pill--start')).toHaveTextContent('Started')
    expect(lines.querySelector('.drc-row .drc-who > .drc-pill--bench')).toHaveTextContent('Bench')
    expect(boom.querySelector('.drc-who > .drc-pill--start')).toBeInTheDocument()
    expect(bust.querySelector('.drc-who > .drc-pill--bench')).toBeInTheDocument()
    expect(freeAgents.querySelector('.drc-pill')).toBeNull()
    expect(started.querySelector('.drc-pill')).toBeNull()
    expect(benched.querySelector('.drc-pill')).toBeNull()
  })

  it('breaks the best and worst team average down by category, under its starters', () => {
    render(<DailyRecapShareCard dark={false} subtitle="Nov 18, 2026" recap={recap} />)
    const strip = document.querySelector('.drc-half--best .drc-strip--teamz')
    expect(strip).toHaveTextContent('REB+1.80PTS-0.35')
    expect(strip?.querySelector('.drc-up')).toHaveTextContent('+1.80')
    expect(strip?.querySelector('.drc-down')).toHaveTextContent('-0.35')
    // A team with no category Z keeps its half as it was.
    expect(document.querySelector('.drc-half--worst .drc-strip--teamz')).toBeNull()
  })

  it('shrinks a date that carries a second night', () => {
    render(<DailyRecapShareCard dark subtitle="Nov 17, 2026 · lines Nov 18, 2026" recap={recap} />)
    expect(screen.getByText('Nov 17, 2026 · lines Nov 18, 2026')).toHaveClass('drc-date--long')
  })

  it('gives teams tied on the points a row each under the one figure', () => {
    const fall = [
      { teamId: 3, name: 'Sliding', totalDelta: -1, rankDelta: -1, categories: [{ category: 'AST', delta: -1 }, { category: 'PTS', delta: 0 }] },
      { teamId: 4, name: 'Slipping', totalDelta: -1, rankDelta: 0, categories: [{ category: 'BLK', delta: -2 }, { category: 'PTS', delta: 1 }] },
    ]
    render(<DailyRecapShareCard dark subtitle="Dec 15, 2026" recap={{ ...recap, fall }} />)
    const [alone, shared] = [...document.querySelectorAll('.drc-move')]
    // One riser: the block as it always was.
    expect(alone).not.toHaveClass('drc-move--shared')
    expect(alone.querySelector('.drc-tied')).toBeNull()
    expect(shared).toHaveClass('drc-move--shared')
    expect(shared.querySelector('.drc-tied')).toHaveTextContent('2 teams tied')
    expect(shared.querySelectorAll('.drc-delta')).toHaveLength(1)
    expect(shared.querySelector('.drc-delta')).toHaveTextContent('−1PTSeach')
    const rows = [...shared.querySelectorAll('.drc-tie li')]
    expect(rows.map(row => row.querySelector('.drc-team')?.textContent)).toEqual(['Sliding', 'Slipping'])
    // Only the categories that moved, and the places only when the team moved.
    expect(rows[0].querySelector('.drc-tie-places')).toHaveTextContent('down 1 place')
    expect(rows[0].querySelector('.drc-tie-cats')).toHaveTextContent('AST −1')
    expect(rows[1].querySelector('.drc-tie-cats')).toHaveTextContent('BLK −2PTS +1')
    expect(rows[1].querySelector('.drc-tie-places')).toBeNull()
    // A team that moved places, or in more than one category, puts every row's categories under its name.
    expect(shared.querySelector('.drc-tie')).toHaveClass('drc-tie--stack')
    const single = fall.map(team => ({ ...team, rankDelta: 0, categories: [{ category: 'AST', delta: -1 }] }))
    cleanup()
    render(<DailyRecapShareCard dark subtitle="Dec 15, 2026" recap={{ ...recap, fall: single }} />)
    expect(document.querySelector('.drc-move--down .drc-tie')).not.toHaveClass('drc-tie--stack')
  })

  it('leaves every section empty when the night had no games', () => {
    const empty: DailyRecap = {
      best: null, worst: null, rise: [], fall: [],
      lines: [], freeAgents: [], started: null, benched: null, pickup: null,
      boom: { shown: [], more: [], total: 0, threshold: 2 },
      bust: { shown: [], more: [], total: 0, threshold: 2 },
    }
    render(
      <DailyRecapShareCard dark={false} subtitle="Nov 19, 2026" recap={empty} />,
    )
    expect(sections()).toHaveLength(10)
    expect(screen.getAllByText('No team started a player')).toHaveLength(2)
    expect(screen.getByText('No team gained points')).toBeInTheDocument()
    expect(screen.getByText('No team lost points')).toBeInTheDocument()
    expect(screen.getByText('No lines yet')).toBeInTheDocument()
    expect(screen.getByText('No free agents')).toBeInTheDocument()
    expect(screen.getByText('No starter with a line')).toBeInTheDocument()
    expect(screen.getByText('No bench player with a line')).toBeInTheDocument()
    expect(screen.getAllByText('None cleared the bar')).toHaveLength(2)
    expect([...document.querySelectorAll('.drc-band-count')].map(count => count.textContent)).toEqual(['0', '0'])
  })

  it('says "No NBA games" instead of empty sections on a night without games', () => {
    const empty: DailyRecap = {
      best: null, worst: null, rise: [], fall: [],
      lines: [], freeAgents: [], started: null, benched: null, pickup: null,
      boom: { shown: [], more: [], total: 0, threshold: 2 },
      bust: { shown: [], more: [], total: 0, threshold: 2 },
    }
    render(<DailyRecapShareCard dark subtitle="Dec 9, 2026" recap={empty} offNight />)
    expect(screen.getByText('Dec 9, 2026')).toBeInTheDocument()
    expect(screen.getByTestId('recap-off-night')).toHaveTextContent('No NBA games')
    expect(screen.queryByText('No lines yet')).toBeNull()
    expect(screen.queryByText('No team started a player')).toBeNull()
    expect(document.querySelector('.drc-band')).toBeNull()
  })

  it('carries its typefaces inside the card, so the exported image has them', () => {
    const css = "@font-face{font-family:'Anton';src:url(data:font/woff2;base64,AAAA) format('woff2')}"
    const { container, rerender } = render(<DailyRecapLoadingCard dark={false} fontCss={css} />)
    expect(container.querySelector('.share-card--recap > style')).toHaveTextContent(css)
    expect(screen.getByText('Loading last night')).toBeInTheDocument()
    rerender(<DailyRecapLoadingCard dark={false} />)
    expect(container.querySelector('style')).toBeNull()
  })

  it('adds the best pickup as a third block in the starter and bench row, only on a night there is one', () => {
    const { rerender } = render(<DailyRecapShareCard dark={false} subtitle="Dec 2, 2026" recap={recap} />)
    const row = screen.getByTestId('recap-solos')
    // No pickup that night: the two blocks, as before.
    expect(row).not.toHaveClass('drc-trio')
    expect(row.querySelectorAll('.drc-solo')).toHaveLength(2)
    expect(screen.getByText('Worst starter performance')).toBeInTheDocument()
    expect(screen.queryByText('Best pickup')).not.toBeInTheDocument()

    const pickup = { ...recap.benched!, id: '77', name: 'Waiver Wonder', lineup: 'started' as const, z: 1.8, addedOn: 'Dec 1', sameDay: false }
    rerender(<DailyRecapShareCard dark={false} subtitle="Dec 2, 2026" recap={{ ...recap, pickup }} />)
    expect(row).toHaveClass('drc-trio')
    const blocks = [...row.querySelectorAll('.drc-solo')] as HTMLElement[]
    expect(blocks).toHaveLength(3)
    const block = blocks[2]
    expect(block).toHaveClass('drc-solo--pick')
    expect(within(block).getByText('Best pickup')).toBeInTheDocument()
    expect(within(block).getByText('Waiver Wonder')).toBeInTheDocument()
    expect(within(block).getByText('Added Dec 1')).toBeInTheDocument()
    expect(block.querySelector('.drc-score span')).toHaveTextContent('+1.80')
    // Started or not: the lineup light, as on the lines of the night.
    expect(block.querySelector('.drc-pill')).toHaveClass('drc-pill--start')
    expect(block.querySelector('.drc-pill')).toHaveTextContent('Started')
    rerender(<DailyRecapShareCard dark={false} subtitle="Dec 2, 2026" recap={{ ...recap, pickup: { ...pickup, lineup: 'bench' } }} />)
    expect(screen.getByTestId('recap-solos').querySelector('.drc-solo--pick .drc-pill')).toHaveTextContent('Bench')
    // The titles shorten to fit a third of the poster.
    expect(screen.getByText('Worst starter')).toBeInTheDocument()
    expect(screen.getByText('Best bench')).toBeInTheDocument()
  })
})
