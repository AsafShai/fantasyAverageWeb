import { describe, expect, it } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '../../test/helpers'
import { espnReturnBody } from '../../utils/injuryBadges'
import { easternToday } from '../../utils/slateWindow'
import { InjuryMark } from '../InjuryMark'

describe('InjuryMark', () => {
  it('shows Out as a status pill, not an icon', () => {
    const { container } = renderWithProviders(<InjuryMark status="Out" />)
    expect(screen.getByLabelText('Out')).toHaveTextContent('OUT')
    expect(container.textContent).not.toMatch(/\p{Extended_Pictographic}/u)
  })

  it('shows other report statuses as short pills', () => {
    renderWithProviders(<InjuryMark status="Questionable" />)
    expect(screen.getByLabelText('Questionable')).toHaveTextContent('Q')
  })

  it('marks ESPN statuses', () => {
    renderWithProviders(<InjuryMark status="Out" source="espn" player="Kawhi Leonard" returnDate="2027-01-02" />)
    expect(screen.getByLabelText('Out (ESPN status)')).toHaveTextContent('OUT')
  })

  it('opens the ESPN return date on click', async () => {
    const user = userEvent.setup()
    renderWithProviders(<InjuryMark status="Day-To-Day" source="espn" player="Kawhi Leonard" returnDate="2027-01-02" />)
    await user.click(screen.getByRole('button', { name: 'Day-To-Day (ESPN status), return date' }))
    await waitFor(() => {
      expect(screen.getByRole('tooltip')).toHaveTextContent('Kawhi Leonard')
      expect(screen.getByRole('tooltip')).toHaveTextContent(espnReturnBody('2027-01-02', { today: easternToday() }))
    })
  })

  it('shows nothing for active players', () => {
    const { container } = renderWithProviders(<InjuryMark status="ACTIVE" />)
    expect(container).toBeEmptyDOMElement()
  })
})
