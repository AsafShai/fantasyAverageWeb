import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { usePageTitle } from '../../hooks/usePageTitle'
import { titleForPath } from '../pageTitles'

describe('page titles', () => {
  it('come from the menu, with the site alone on Home and unknown pages', () => {
    expect(titleForPath('/players')).toBe('Players')
    expect(titleForPath('/box-scores/')).toBe('Box Scores')
    expect(titleForPath('/settings')).toBe('Settings')
    expect(titleForPath('/team/3')).toBe('Team')
    expect(titleForPath('/')).toBeNull()
    expect(titleForPath('/nowhere')).toBeNull()
  })

  it('name the tab', () => {
    const Page = ({ title }: { title: string | null }) => { usePageTitle(title); return null }
    const { rerender } = render(<Page title="Some Player" />)
    expect(document.title).toBe('Some Player · Fantasy League')
    rerender(<Page title={null} />)
    expect(document.title).toBe('Fantasy League')
  })
})
