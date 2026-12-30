import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { stripMonths } from '../../../utils/teamNights'
import { NightStrip } from '../NightStrip'

const months = stripMonths('2026-10-30', '2026-11-08', '2026-11-05', () => ({ play: 4, b2b: 1 }))
const strip = (night: string, onPick = vi.fn()) => ({
  onPick,
  view: <NightStrip arrows months={months} night={night} tonight="2026-11-05" first="2026-10-30" last="2026-11-08" live={false} onPick={onPick} />,
})

describe('NightStrip', () => {
  it('steps a night at a time and stops at the ends of the season', () => {
    const { view, onPick } = strip('2026-11-01')
    const { rerender } = render(view)
    fireEvent.click(screen.getByRole('button', { name: 'Night before' }))
    expect(onPick).toHaveBeenLastCalledWith('2026-10-31')
    fireEvent.click(screen.getByRole('button', { name: 'Night after' }))
    expect(onPick).toHaveBeenLastCalledWith('2026-11-02')
    fireEvent.click(screen.getByRole('button', { name: 'Today' }))
    expect(onPick).toHaveBeenLastCalledWith('2026-11-05')
    rerender(strip('2026-10-30').view)
    expect(screen.getByRole('button', { name: 'Night before' })).toBeDisabled()
    rerender(strip('2026-11-08').view)
    expect(screen.getByRole('button', { name: 'Night after' })).toBeDisabled()
    rerender(strip('2026-11-05').view)
    expect(screen.queryByRole('button', { name: 'Today' })).toBeNull()
  })

  it('shows how many play, names the picked night, and picks on a click', () => {
    const { view, onPick } = strip('2026-11-05')
    render(view)
    const today = screen.getByRole('button', { name: /^Today, Thursday, November 5: 4 players have a game, 1 on a back-to-back/ })
    expect(today).toHaveAttribute('aria-pressed', 'true')
    expect(today).toHaveTextContent('4 play')
    fireEvent.click(screen.getByRole('button', { name: /^Friday, October 30/ }))
    expect(onPick).toHaveBeenLastCalledWith('2026-10-30')
  })

  it('moves with the arrow keys, a week with Page Up and Down', () => {
    const { view, onPick } = strip('2026-11-05')
    render(view)
    const picked = screen.getByRole('button', { pressed: true })
    fireEvent.keyDown(picked, { key: 'ArrowLeft' })
    expect(onPick).toHaveBeenLastCalledWith('2026-11-04')
    fireEvent.keyDown(picked, { key: 'PageUp' })
    expect(onPick).toHaveBeenLastCalledWith('2026-10-30')
    fireEvent.keyDown(picked, { key: 'PageDown' })
    expect(onPick).toHaveBeenLastCalledWith('2026-11-08')
  })

  it('jumps to a date from the month', () => {
    const { view, onPick } = strip('2026-11-05')
    render(view)
    fireEvent.change(screen.getByLabelText('Jump to a date, November 2026'), { target: { value: '2026-10-31' } })
    expect(onPick).toHaveBeenLastCalledWith('2026-10-31')
  })
})
