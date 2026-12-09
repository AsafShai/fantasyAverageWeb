import { useState } from 'react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { HideColumns } from '../HideColumns'
import { rankingColumnGroups, setColumnsHidden } from '../rankingColumns'

const CATS = ['FG%', 'PTS', 'REB']

function Harness({ initial = [] as string[] }) {
  const [hidden, setHidden] = useState<string[]>(initial)
  const groups = rankingColumnGroups({ categories: CATS, label: c => c, minutesLabel: 'MPG', showGain: false })
  return (
    <>
      <HideColumns
        groups={groups}
        hidden={new Set(hidden)}
        onToggle={id => setHidden(h => (h.includes(id) ? h.filter(x => x !== id) : [...h, id]))}
        onSetHidden={(ids, hide) => setHidden(h => setColumnsHidden(h, ids, hide))}
        onShowAll={() => setHidden([])}
      />
      <output data-testid="hidden">{[...hidden].sort().join(',')}</output>
    </>
  )
}

describe('setColumnsHidden', () => {
  it('hides every listed column and keeps the others hidden', () => {
    expect(setColumnsHidden(['gp', 'PTS'], ['FG%', 'PTS'], true)).toEqual(['gp', 'FG%', 'PTS'])
  })

  it('shows every listed column and leaves the rest alone', () => {
    expect(setColumnsHidden(['gp', 'FG%', 'PTS'], ['FG%', 'PTS', 'REB'], false)).toEqual(['gp'])
  })
})

describe('HideColumns', () => {
  it('hides all Z-score columns at once, then shows them again', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByText('Columns'))

    await user.click(screen.getByRole('button', { name: 'Hide all Z-scores columns' }))
    expect(screen.getByTestId('hidden')).toHaveTextContent(['FG%', 'PTS', 'REB'].sort().join(','))
    for (const chip of within(screen.getByRole('group', { name: 'Z-scores' })).getAllByRole('button')) {
      expect(chip).toHaveAttribute('aria-pressed', 'false')
    }
    // Stats with the same category names stay shown.
    for (const chip of within(screen.getByRole('group', { name: 'Stats' })).getAllByRole('button')) {
      expect(chip).toHaveAttribute('aria-pressed', 'true')
    }

    await user.click(screen.getByRole('button', { name: 'Show all Z-scores columns' }))
    expect(screen.getByTestId('hidden')).toHaveTextContent(/^$/)
  })

  it('hides the rest of a group when only some of it is hidden', async () => {
    const user = userEvent.setup()
    render(<Harness initial={['PTS']} />)
    await user.click(screen.getByText('Columns'))
    await user.click(screen.getByRole('button', { name: 'Hide all Z-scores columns' }))
    expect(screen.getByTestId('hidden')).toHaveTextContent(['FG%', 'PTS', 'REB'].sort().join(','))
  })

  it('offers no group button for a one-column group', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByText('Columns'))
    expect(screen.queryByRole('button', { name: /all Rankings columns/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Hide all Stats columns' })).toBeInTheDocument()
  })
})
