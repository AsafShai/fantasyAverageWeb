import { expect, it } from 'vitest'
import { generateApiTypes } from '../../../../scripts/api-types.mjs'
import committed from '../api.ts?raw'
import schema from '../openapi.json?raw'

// openapi.json itself is held to the backend by backend/tests/test_openapi_export.py.
it('api.ts is what openapi.json generates (if not, run `npm run api:types` and commit the result)', async () => {
  expect(committed === await generateApiTypes(schema)).toBe(true)
}, 30_000)
