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
        avgPace={5}
        gameDaysLeft={50}
        gameDaysElapsed={3}
      />,
    )
    expect(screen.getByRole('heading', { name: /slot usage/i })).toBeInTheDocument()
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
        avgPace={50}
        gameDaysLeft={40}
        gameDaysElapsed={40}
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
  })
})
