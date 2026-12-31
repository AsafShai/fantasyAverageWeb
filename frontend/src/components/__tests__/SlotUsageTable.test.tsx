import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import SlotUsageTable from '../SlotUsageTable'

describe('SlotUsageTable', () => {
  it('renders a row for each lineup slot', () => {
    const slotUsage = {
      PG: { games_used: 10, cap: 82, remaining: 72 },
    }
    render(
      <SlotUsageTable
        slotUsage={slotUsage}
        pace={{ avgPace: 5, gameDaysLeft: 50, gameDaysElapsed: 3 }}
      />,
    )
    expect(screen.getByRole('table', { name: 'Lineup slot use' })).toBeInTheDocument()
    expect(screen.getByText('PG')).toBeInTheDocument()
    expect(screen.getByText('SG')).toBeInTheDocument()
  })

  it('shows an alert banner when slots are far from NBA pace', () => {
    const slotUsage = {
      PG: { games_used: 44, cap: 82, remaining: 38 },
      SF: { games_used: 56, cap: 82, remaining: 26 },
    }
    render(
      <SlotUsageTable
        slotUsage={slotUsage}
        pace={{ avgPace: 50, gameDaysLeft: 40, gameDaysElapsed: 40 }}
      />,
    )
    expect(screen.getByTestId('slot-usage-alert')).toBeInTheDocument()
    expect(screen.getByTestId('slot-balance-severity')).toBeInTheDocument()
    expect(screen.getByTestId('slot-usage-guidance')).toBeInTheDocument()
    expect(screen.getByText('Fill')).toBeInTheDocument()
    expect(screen.getByText('Too many')).toBeInTheDocument()
    const guidance = screen.getByTestId('slot-usage-guidance')
    expect(guidance).toHaveTextContent('PG')
    expect(guidance).toHaveTextContent('−6')
    expect(guidance).toHaveTextContent('SF')
    expect(guidance).toHaveTextContent('+6')
    expect(guidance).toHaveTextContent('Unless must-start or heavy game nights.')
  })

  it('keeps the must-start note off a Fill-only plan', () => {
    render(
      <SlotUsageTable
        slotUsage={{
          PG: { games_used: 44, cap: 82, remaining: 38 },
          SF: { games_used: 50, cap: 82, remaining: 32 },
        }}
        pace={{ avgPace: 50, gameDaysLeft: 40, gameDaysElapsed: 40 }}
      />,
    )
    expect(screen.getByText('Fill')).toBeInTheDocument()
    expect(screen.queryByText('Too many')).toBeNull()
    expect(screen.queryByText('Unless must-start or heavy game nights.')).toBeNull()
  })

  it('says how far each slot is from the NBA pace, in words', () => {
    render(
      <SlotUsageTable
        slotUsage={{
          PG: { games_used: 44, cap: 82, remaining: 38 },
          SG: { games_used: 50, cap: 82, remaining: 32 },
          SF: { games_used: 56, cap: 82, remaining: 26 },
        }}
        pace={{ avgPace: 50, gameDaysLeft: 40, gameDaysElapsed: 40 }}
      />,
    )
    const row = (slot: string) => screen.getByRole('rowheader', { name: new RegExp(`^${slot}`) }).closest('tr')!
    expect(row('PG')).toHaveTextContent('6 behind')
    expect(row('SG')).toHaveTextContent('on pace')
    expect(row('SF')).toHaveTextContent('6 ahead')
  })
})
