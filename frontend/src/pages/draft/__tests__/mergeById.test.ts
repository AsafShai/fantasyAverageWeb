import { expect, it } from 'vitest'
import { mergeById } from '../useAdpDetails'

it('mergeById keeps the same map when nothing changed, and adds new rows otherwise', () => {
  const a = { id: 'a' }
  const one = mergeById(new Map(), [a])
  expect(mergeById(one, [a])).toBe(one)
  const two = mergeById(one, [{ id: 'b' }])
  expect([...two.keys()]).toEqual(['a', 'b'])
  expect(one.size).toBe(1)
})
