import { defineConfig } from 'vite'
import { configDefaults } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { bootPlugin } from './scripts/bootPlugin.ts'

// The commit a build was made from, so a crash report says which release it came from.
const APP_VERSION = process.env.RENDER_GIT_COMMIT?.slice(0, 7) || 'local'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    ...bootPlugin(APP_VERSION),
  ],
  define: { __APP_VERSION__: JSON.stringify(APP_VERSION) },
  build: {
    rollupOptions: {
      // The browser tests also need the component preview page, which the site
      // itself doesn't ship.
      input: process.env.E2E_BUILD ? ['index.html', 'mobile-kit.html'] : undefined,
      output: {
        codeSplitting: {
          // Capture only the matched packages, not everything they depend on:
          // recharts depends on @reduxjs/toolkit/react-redux, which the app's
          // store needs at startup, so capturing dependencies dragged the
          // whole chart library into every first page load.
          includeDependenciesRecursively: false,
          groups: [
            { name: 'recharts', test: /node_modules[\\/]recharts/ },
            { name: 'react-table', test: /node_modules[\\/]@tanstack[\\/]react-table/ },
          ],
        },
      },
    },
  },
  test: {
    setupFiles: ['./src/test/setup.ts'],
    // Playwright specs live in e2e/ and run with `npm run test:e2e`.
    exclude: [...configDefaults.exclude, 'e2e/**'],
    projects: [
      // Plain logic runs without a browser environment: starting jsdom took far
      // longer than the tests. A .test.ts that needs one starts with
      // `// @vitest-environment jsdom`.
      // Its files share one module graph per worker (isolate: false), which costs
      // about half the CPU: a logic test must put back any global or module state it changes.
      { extends: true, test: { name: 'logic', include: ['src/**/*.test.ts'], environment: 'node', isolate: false } },
      { extends: true, test: { name: 'components', include: ['src/**/*.test.tsx'], environment: 'jsdom' } },
    ],
  },
})
