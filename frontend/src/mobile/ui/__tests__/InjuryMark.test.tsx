import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { InjuryMark } from '../InjuryMark'

describe('InjuryMark', () => {
  it('shows Out as a status pill, not an icon', () => {
    const { container } = render(<InjuryMark status="Out" />)
    expect(screen.getByLabelText('Out')).toHaveTextContent('OUT')
    expect(container.textContent).not.toMatch(/\p{Extended_Pictographic}/u)
  })

  it('shows other report statuses as short pills', () => {
    render(<InjuryMark status="Questionable" />)
    expect(screen.getByLabelText('Questionable')).toHaveTextContent('Q')
  })

  it('marks ESPN statuses', () => {
    render(<InjuryMark status="Out" source="espn" />)
    expect(screen.getByLabelText('Out (ESPN status)')).toHaveTextContent('OUT')
  })

  it('shows nothing for active players', () => {
    const { container } = render(<InjuryMark status="ACTIVE" />)
    expect(container).toBeEmptyDOMElement()
  })
})
