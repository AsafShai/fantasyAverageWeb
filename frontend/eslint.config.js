import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { globalIgnores } from 'eslint/config'
import uiKit from './eslint/ui-kit.js'

// `npm run lint` keeps results between runs. ESLint drops them when this config
// changes, but it cannot see inside our own rules, so their source is part of it.
const uiKitHash = createHash('sha1').update(readFileSync(new URL('./eslint/ui-kit.js', import.meta.url))).digest('hex')

export default tseslint.config([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
  },
  uiKit,
  { settings: { uiKitHash } },
])
