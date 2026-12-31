import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { overrideKey } from '../../../utils/leagueActivity'
import { TradeReportLoadingCard, TradeReportShareCard } from '../TradeReportShareCard'
import { buildTradeReport } from '../tradeReportPayload'
import { INPUT, TRADE } from './tradeReportFixture'

const report = buildTradeReport(INPUT)!

describe('TradeReportShareCard', () => {
  it('heads the poster with the trade date and how long it covers', () => {
    render(<TradeReportShareCard dark report={report} />)
    expect(screen.getByText('Nov 9, 2026')).toBeInTheDocument()
    expect(screen.getByText('52 days on · through Dec 31')).toBeInTheDocument()
  })

  it('sets the two sides face to face: name, average z, games and who they received', () => {
    render(<TradeReportShareCard dark report={report} />)
    const left = within(screen.getByTestId('trade-half-0'))
    expect(left.getByText('NUM1 received')).toBeInTheDocument()
    expect(left.getByText('Dorelit')).toBeInTheDocument()
    expect(left.getByText('+0.56')).toBeInTheDocument()
    expect(left.getByText('7 games')).toBeInTheDocument()
    expect(left.getAllByRole('listitem').map(li => li.textContent)).toEqual(['Mitchell+1.00', 'Randle+0.53', 'Sarr−0.17'])
    const right = within(screen.getByTestId('trade-half-1'))
    expect(right.getByText('−0.13')).toBeInTheDocument()
    expect(right.getAllByRole('listitem').map(li => li.textContent)).toEqual(['Shead−0.03', 'Mobley−0.16', 'IJJackson—'])
  })

  it('marks the categories a side leads per game', () => {
    render(<TradeReportShareCard dark report={report} />)
    const right = within(screen.getByTestId('trade-half-1'))
    expect(right.getByText('6.7')).toHaveClass('drc-up')
    expect(right.getByText('13.9')).not.toHaveClass('drc-up')
  })

  it('shows what each side got: a category a line, per game with the total, and no winner', () => {
    render(<TradeReportShareCard dark report={report} />)
    const versus = within(screen.getByTestId('trade-versus'))
    expect(versus.getByText('What each side got')).toBeInTheDocument()
    const lines = [...screen.getByTestId('trade-versus').querySelectorAll('.trp-vs-row')].map(row => row.textContent)
    expect(lines).toEqual(['NUM1HHT', 'GP715', 'FG%46/94+0.5648.946.8−0.1374/158', 'FT%28/35+0.5680.058.0−0.1340/69', '3PM14+0.562.01.4−0.1321', 'REB32+0.564.66.7−0.13101', 'AST40+0.565.74.0−0.1360', 'STL9+0.561.30.7−0.1311', 'BLK3+0.560.40.5−0.138', 'PTS134+0.5619.113.9−0.13209'])
    const [mine, theirs] = screen.getByTestId('trade-versus').querySelectorAll('.trp-vs-row:nth-child(3) .trp-vs-bar i')
    expect([(mine as HTMLElement).style.width, (theirs as HTMLElement).style.width]).toEqual(['31.8%', '68.2%'])
    expect(screen.queryByText(/Leads \d+ of/)).toBeNull()
    // The side ahead is lit: REB is the second side's, PTS the first's, GP nobody's.
    const rows = [...screen.getByTestId('trade-versus').querySelectorAll('.trp-vs-row')]
    expect(rows[5]).toHaveClass('trp-vs-row--lead1')
    expect(rows[9]).toHaveClass('trp-vs-row--lead0')
    expect(rows[1].className).toBe('trp-vs-row')
  })

  it('lists every player with his dates, what became of him, rank and z', () => {
    render(<TradeReportShareCard dark report={report} />)
    const right = within(screen.getByTestId('trade-panel-1'))
    expect(right.getByText('Nov 9 – Dec 31 · 12 of 23 games')).toBeInTheDocument()
    expect(right.getByText('Still on roster')).toHaveClass('drc-pill--start')
    expect(right.getByText('Missed games')).toHaveClass('drc-pill--ir')
    expect(right.getByText('#165', { selector: '.drc-score span' })).toHaveClass('drc-down')
    expect(right.getByText('#137', { selector: '.drc-score span' })).not.toHaveClass('drc-down')
    expect(right.queryByText(/of 300/)).toBeNull()
    const left = within(screen.getByTestId('trade-panel-0'))
    expect(left.getAllByText(/^Traded on/)[0]).toHaveClass('trp-pill--traded')
    expect(left.getByText('+1.00', { selector: '.drc-score span' })).toHaveClass('drc-up')
    expect(left.getByText('#19', { selector: '.drc-score span' })).toHaveClass('drc-up')
  })

  it('puts initials where a player has no photo, or his photo fails', () => {
    const { container } = render(<TradeReportShareCard dark report={report} />)
    // Jackson has no ESPN id: no image is asked for, in either place he shows.
    expect(container.querySelectorAll('.trp-mark')).toHaveLength(2)
    expect(container.querySelectorAll('img.drc-avatar')).toHaveLength(10)
    const [first] = container.querySelectorAll('img.drc-avatar')
    expect(first.getAttribute('src')).toContain('/players/full/12.png')
    fireEvent.error(first)
    expect(container.querySelectorAll('.trp-mark')).toHaveLength(3)
    expect(container.querySelectorAll('.trp-mark')[0].textContent).toBe('DM')
  })

  it('starts a player whose photo already failed on his initials, and reports a new failure', () => {
    const failed: number[] = []
    const { container } = render(<TradeReportShareCard dark report={report} noPhoto={new Set([12])} onPhotoError={id => failed.push(id)} />)
    expect([...container.querySelectorAll('.trp-mark')].map(mark => mark.textContent)).toContain('DM')
    expect(container.querySelector('img[src*="/full/12.png"]')).toBeNull()
    expect(container.querySelectorAll('img[src*="/full/13.png"]')).toHaveLength(2)
    fireEvent.error(container.querySelector('img[src*="/full/13.png"]')!)
    expect(failed).toEqual([13])
  })

  it('shows a quiet dash where a side or a player has no z', () => {
    const none = buildTradeReport({ ...INPUT, overrides: { [overrideKey(TRADE.id, 21)]: false, [overrideKey(TRADE.id, 23)]: false } })!
    render(<TradeReportShareCard dark report={none} />)
    expect(within(screen.getByTestId('trade-half-1')).getByText('—', { selector: '.drc-total .trp-none' })).toBeInTheDocument()
  })

  it('steps the tiles down once a side has more than five players', () => {
    const six = { ...TRADE, sides: [{ ...TRADE.sides[0], received: [...TRADE.sides[0].received, ...TRADE.sides[0].received.map(s => ({ ...s, player_id: s.player_id + 100 }))] }, TRADE.sides[1]] }
    const { container } = render(<TradeReportShareCard dark report={buildTradeReport({ ...INPUT, trade: six })!} />)
    expect(container.querySelectorAll('.drc-starters.trp-many')).toHaveLength(1)
  })

  it('dims a player the viewer left out and says how many were', () => {
    const left = buildTradeReport({ ...INPUT, overrides: { [overrideKey(TRADE.id, 21)]: false } })!
    const { container } = render(<TradeReportShareCard dark report={left} />)
    expect(container.querySelectorAll('.trp-out')).toHaveLength(2)
    expect(screen.getByText('1 player left out of the totals')).toBeInTheDocument()
    expect(screen.getByText('Not counted')).toBeInTheDocument()
  })

  it('says nothing about players left out when all are counted', () => {
    render(<TradeReportShareCard dark report={report} />)
    expect(screen.queryByText(/left out of the totals/)).toBeNull()
  })

  it('has a loading poster with the same masthead', () => {
    render(<TradeReportLoadingCard dark />)
    expect(screen.getByText('Loading the trade')).toBeInTheDocument()
  })
})
