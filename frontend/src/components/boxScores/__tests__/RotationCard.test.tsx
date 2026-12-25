import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/helpers'
import BoxScorePanel from '../BoxScorePanel'
import RotationCard from '../RotationCard'
import type { GameBoxScore } from '../../../types/boxScore'
import fixture from './fixtures/boxscore-401910007.json'
import fouledFixture from './fixtures/boxscore-401910100.json'

const game = fixture as unknown as GameBoxScore
// DET @ IND, Dec 13 2026: two ejections, nine technicals, a flagrant.
const fouled = fouledFixture as unknown as GameBoxScore

// The setup's desktop matchMedia, put back after a test switches to a phone.
const desktopMedia = vi.mocked(window.matchMedia).getMockImplementation()!
afterEach(() => {
  vi.mocked(window.matchMedia).mockImplementation(desktopMedia)
})

function phoneWidth() {
  vi.mocked(window.matchMedia).mockImplementation((query: string) => ({
    matches: query.includes('767px'),
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }))
}

describe('RotationCard', () => {
  it('starts collapsed, opens on click and remembers it', async () => {
    const user = userEvent.setup()
    renderWithProviders(<RotationCard game={game} side="away" />)
    const toggle = screen.getByRole('button', { name: /Rotation/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryAllByTestId('rotation-row')).toHaveLength(0)
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(localStorage.getItem('fw:box-rotation-open')).toBe('1')
    // Everyone who played: 5 starters, 7 from the bench.
    expect(screen.getAllByTestId('rotation-row')).toHaveLength(12)
    expect(screen.getByText('Starters')).toBeInTheDocument()
    expect(screen.getByText('Bench')).toBeInTheDocument()
    await user.click(toggle)
    expect(localStorage.getItem('fw:box-rotation-open')).toBeNull()
  })

  it('shows one pick\'s stints, then the time two picks shared', async () => {
    localStorage.setItem('fw:box-rotation-open', '1')
    const user = userEvent.setup()
    renderWithProviders(<RotationCard game={game} side="away" />)
    const spencer = screen.getByRole('button', { name: 'Compare Cam Spencer' })
    await user.click(spencer)
    expect(screen.getByRole('button', { name: 'Remove Cam Spencer' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('Cam Spencer on the floor')).toBeInTheDocument()
    expect(within(screen.getByRole('table', { name: 'Stints' })).getAllByRole('row')).toHaveLength(7)

    await user.click(screen.getByRole('button', { name: 'Compare Jaylen Wells' }))
    const together = screen.getByTestId('rotation-together')
    expect(together).toHaveTextContent('Spencer + Wells')
    const stretches = screen.getByRole('table', { name: 'Stretches on the floor together' })
    expect(within(stretches).getAllByRole('row').length).toBeGreaterThan(1)
    expect(screen.getByRole('button', { name: 'Remove Jaylen Wells from the comparison' })).toBeInTheDocument()
    expect(screen.getAllByText(/of it together/)).toHaveLength(2)

    // Hovering a bar fills the detail strip, with the shared part for a pick.
    await user.hover(screen.getAllByRole('button', { name: /^Jaylen Wells, stint 1 of 3/ })[0])
    expect(screen.getByText('Stint 1 of 3')).toBeInTheDocument()
    expect(screen.getByText(/of it with all picked players/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Clear' }))
    expect(screen.queryByTestId('rotation-together')).not.toBeInTheDocument()
  })

  it('is not rendered for a box without player ids on its plays', () => {
    const old = { ...game, plays: game.plays!.map(play => ({ ...play, athlete_ids: undefined })) } as unknown as typeof game
    renderWithProviders(<RotationCard game={old} side="home" />)
    expect(screen.queryByTestId('rotation-card')).not.toBeInTheDocument()
  })

  it('stays hidden while No spoilers hides the game, and comes after the play-by-play', () => {
    const { unmount } = renderWithProviders(<BoxScorePanel game={game} hideScores onToggleReveal={() => {}} />)
    expect(screen.queryByTestId('rotation-card')).not.toBeInTheDocument()
    unmount()
    renderWithProviders(<BoxScorePanel game={game} hideScores={false} />)
    const card = screen.getByTestId('rotation-card')
    // Sits after the play-by-play, at the end of the panel.
    const pbp = screen.getByText('Play-by-play', { exact: true })
    expect(pbp.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('stacks rows and zooms one quarter on a phone', async () => {
    phoneWidth()
    localStorage.setItem('fw:box-rotation-open', '1')
    const user = userEvent.setup()
    renderWithProviders(<RotationCard game={game} side="home" />)
    const zoom = screen.getByRole('group', { name: 'Zoom the timeline' })
    expect(within(zoom).getAllByRole('button').map(b => b.textContent)).toEqual(['Game', 'Q1', 'Q2', 'Q3', 'Q4'])
    const allen = screen.getByRole('button', { name: /^Compare Jarrett Allen/ })
    expect(allen).toHaveTextContent('30min')
    await user.click(allen)
    await user.click(screen.getByRole('button', { name: /^Compare Donovan Mitchell/ }))
    expect(screen.getByTestId('rotation-summary')).toHaveTextContent('Together · Allen + Mitchell')
    await user.click(within(zoom).getByRole('button', { name: 'Q2' }))
    expect(within(zoom).getByRole('button', { name: 'Q2' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('rotation-together')).toHaveTextContent(/in Q2/)
    // Minutes become time in that quarter: Allen 4:46 + 3:32.
    expect(screen.getByRole('button', { name: /Remove Jarrett Allen/ })).toHaveTextContent('8:18')
    const details = screen.getByRole('button', { name: 'Details' })
    await user.click(details)
    expect(details).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('table', { name: 'Stretches on the floor together' })).toBeInTheDocument()
  })

  it('marks a live game: open stints, now line, future quarters disabled', () => {
    phoneWidth()
    localStorage.setItem('fw:box-rotation-open', '1')
    // Cut the game at Q3 4:12-ish: keep plays through the first row at or after it.
    const plays = game.plays!
    const cut = plays.findIndex(play => play.period === 3 && play.clock.startsWith('4:'))
    const sofar = plays.slice(0, cut + 1)
    const onCourt = new Set(['3908809', '4066328'])
    const mark = (lines: typeof game.away.starters) => lines.map(line => ({ ...line, on_court: onCourt.has(line.player_id) }))
    const live: GameBoxScore = { ...game, status: 'live', plays: sofar, home: { ...game.home, starters: mark(game.home.starters), bench: mark(game.home.bench) } }
    renderWithProviders(<RotationCard game={live} side="home" />)
    const zoom = screen.getByRole('group', { name: 'Zoom the timeline' })
    expect(within(zoom).getByRole('button', { name: 'Q3' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(zoom).getByRole('button', { name: 'Q4' })).toBeDisabled()
    expect(screen.getAllByTestId('rotation-now').length).toBeGreaterThan(0)
    expect(screen.getAllByTestId('rotation-future').length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: /^Compare Donovan Mitchell, on the court/ })).toBeInTheDocument()
  })
})

const callsOf = (name: string) =>
  screen.getAllByTestId('rotation-call').filter(mark => mark.getAttribute('aria-label')!.startsWith(`${name},`))

describe('RotationCard fouls', () => {
  it('puts every call on the timeline, in order, and a marker shows the call', async () => {
    localStorage.setItem('fw:box-rotation-open', '1')
    const user = userEvent.setup()
    renderWithProviders(<RotationCard game={fouled} side="away" />)
    expect(screen.getByRole('button', { name: 'Fouls on the timeline' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText(/DET: 19 personal fouls · 6 technicals · 2 ejected/)).toBeInTheDocument()
    // Close calls share a marker ("4·T2·EJ"), so compare the run of marks.
    const thompson = callsOf('Ausar Thompson')
    expect(thompson.map(mark => mark.textContent).join('·')).toBe('1·T·2·3·T2·EJ')
    expect(callsOf('Duncan Robinson').map(mark => mark.textContent).join('·')).toBe('1·2·T·T2·EJ')

    await user.hover(thompson.find(mark => /Ejected/.test(mark.getAttribute('aria-label')!))!)
    const detail = screen.getByTestId('rotation-detail')
    expect(detail).toHaveTextContent('Ausar Thompson')
    expect(detail).toHaveTextContent('Second technical: automatic ejection')

    // The name carries EJ; the PF column is the official box.
    const row = screen.getByRole('button', { name: 'Compare Ausar Thompson' }).closest('[data-testid="rotation-row"]')!
    expect(within(row as HTMLElement).getByText('EJ')).toBeInTheDocument()
    expect(row).toHaveTextContent(/3$/)
  })

  it('shows a pick\'s fouls in the summary and in the stint table', async () => {
    localStorage.setItem('fw:box-rotation-open', '1')
    const user = userEvent.setup()
    renderWithProviders(<RotationCard game={fouled} side="away" />)
    await user.click(screen.getByRole('button', { name: 'Compare Ausar Thompson' }))
    expect(screen.getByText(/3 PF · 2 technicals/)).toBeInTheDocument()
    expect(screen.getByText(/^Ejected Q4/)).toBeInTheDocument()
    const stints = screen.getByRole('table', { name: 'Stints' })
    expect(within(stints).getByRole('columnheader', { name: 'Fouls' })).toBeInTheDocument()
    expect(within(stints).getAllByText('EJ')).toHaveLength(1)
  })

  it('turns the markers off, and remembers it', async () => {
    localStorage.setItem('fw:box-rotation-open', '1')
    const user = userEvent.setup()
    renderWithProviders(<RotationCard game={fouled} side="away" />)
    const toggle = screen.getByRole('button', { name: 'Fouls on the timeline' })
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-pressed', 'false')
    expect(screen.queryAllByTestId('rotation-call')).toHaveLength(0)
    expect(localStorage.getItem('fw:box-rotation-fouls')).toBe('0')
    // Bars stay, and so does the PF column.
    expect(screen.getAllByTestId('rotation-row')).toHaveLength(12)
    expect(screen.getByText('PF')).toBeInTheDocument()
  })

  it('puts calls on no player on a team row', async () => {
    localStorage.setItem('fw:box-rotation-open', '1')
    const user = userEvent.setup()
    renderWithProviders(<RotationCard game={fouled} side="home" />)
    const team = screen.getByTestId('rotation-team-row')
    expect(team).toHaveTextContent('IND team')
    const [delay] = within(team).getAllByTestId('rotation-call')
    expect(delay).toHaveTextContent('T')
    await user.hover(delay)
    expect(screen.getByTestId('rotation-detail')).toHaveTextContent(/Delay of game technical.*Q4 7:11/)
  })

  it('notes the official +/- when the stints add up to another number', async () => {
    localStorage.setItem('fw:box-rotation-open', '1')
    const user = userEvent.setup()
    renderWithProviders(<RotationCard game={fouled} side="away" />)
    // Collins: -13 both ways, so no note.
    await user.click(screen.getByRole('button', { name: 'Compare John Collins' }))
    expect(screen.queryByRole('button', { name: 'Why two +/- numbers?' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Clear' }))
    // Robinson: the stints add up to -12, the box score says -10.
    await user.click(screen.getByRole('button', { name: 'Compare Duncan Robinson' }))
    expect(screen.getByTestId('rotation-detail').previousElementSibling).toHaveTextContent('+/- -12 · box score -10')
    const why = screen.getByRole('button', { name: 'Why two +/- numbers?' })
    expect(screen.queryByTestId('rotation-pm-note')).not.toBeInTheDocument()
    await user.click(why)
    expect(why).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByTestId('rotation-pm-note')).toHaveTextContent("ESPN's official number")
  })

  it('opens a tapped call under its row on a phone, without picking the player', async () => {
    phoneWidth()
    localStorage.setItem('fw:box-rotation-open', '1')
    const user = userEvent.setup()
    renderWithProviders(<RotationCard game={fouled} side="away" />)
    const robinson = screen.getByRole('button', { name: /^Compare Duncan Robinson/ })
    expect(robinson).toHaveTextContent('2 PF')
    expect(robinson).toHaveTextContent('EJ')
    expect(robinson).toHaveAccessibleName(/, ejected$/)
    const marks = callsOf('Duncan Robinson')
    await user.click(marks[marks.length - 1])
    const callout = screen.getByTestId('rotation-callout')
    expect(callout).toHaveTextContent('Second technical: automatic ejection')
    expect(screen.getByRole('button', { name: /^Compare Duncan Robinson/ })).toHaveAttribute('aria-pressed', 'false')
    await user.click(within(callout).getByRole('button', { name: 'Close call details' }))
    expect(screen.queryByTestId('rotation-callout')).not.toBeInTheDocument()
  })
})
