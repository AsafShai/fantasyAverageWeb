import { describe, expect, it, vi } from 'vitest'

vi.mock('../../../config/featureFlags', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../config/featureFlags')>()),
  FF_ROSTER_LAB: true,
  FF_TRADE_MERGE: true,
}))

describe('FF_TRADE_MERGE', () => {
  it('hides the Trade Roster Effect links: its Roster impact lives on the Trade Analyzer', async () => {
    const { getNavGroups } = await import('../../../components/navConfig')
    const { SEARCHABLE_PAGES } = await import('../../../constants/searchablePages')
    const paths = getNavGroups().flatMap(g => g.items.map(i => i.path))
    expect(paths).toContain('/trade')
    expect(paths).not.toContain('/trade-effect')
    expect(SEARCHABLE_PAGES.map(p => p.path)).not.toContain('/trade-effect')
  })
})
