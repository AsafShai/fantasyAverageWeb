import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import NameEntryModal from '../NameEntryModal'

it('keeps the typed name for the next time it opens', async () => {
  const form = (open: boolean) => <NameEntryModal open={open} bestStreak={3} onSubmit={vi.fn()} onDismiss={vi.fn()} />
  const { rerender } = render(form(true))
  await userEvent.type(screen.getByRole('textbox'), 'Dana')
  rerender(form(false))
  expect(screen.queryByRole('dialog')).toBeNull()
  rerender(form(true))
  expect(screen.getByRole('textbox')).toHaveValue('Dana')
})
