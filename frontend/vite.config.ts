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
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    // Playwright specs live in e2e/ and run with `npm run test:e2e`.
    exclude: [...configDefaults.exclude, 'e2e/**'],
  },
})
