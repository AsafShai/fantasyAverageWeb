/*
 * Fills index.html's `boot:` marks, so the page frame shows before any file of
 * the app has arrived:
 *   - src/boot/boot.ts, bundled and inlined
 *   - the colours the frame uses, copied from the site's own theme files
 *   - an early connection to the API host, and the site's address for link previews
 * and, in a build, loads the app's stylesheets without holding up the first
 * paint. They stay first in <head>: Vite adds each page's own styles after them,
 * and those must win. src/boot/mainStyles.ts keeps the app waiting for them.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { build, loadEnv, type Plugin, type Rolldown } from 'vite'

const ROOT = join(import.meta.dirname, '..')
/** Where the site lives, for the absolute addresses link previews need. Render sets its own. */
const SITE_URL = process.env.RENDER_EXTERNAL_URL || 'https://fantasyleagueinfo.onrender.com'

/** Pages whose code starts downloading with the app's own. */
const PRELOADED: [route: string, page: string][] = [
  ['^/$', 'Today'],
  ['^/rankings/?$', 'Rankings'],
  ['^/team/', 'TeamDetail'],
  ['^/players/?$', 'Players'],
  ['^/player/', 'PlayerProfile'],
  ['^/box-scores/?$', 'BoxScores'],
  ['^/fantasy-night/?$', 'FantasyNight'],
]

const THEME_FILES = ['node_modules/tailwindcss/theme.css', 'src/ui/theme.css', 'src/mobile/tokens.css']

/** The custom properties `css` uses, with everything they refer to, for light and dark. */
export function themeFor(css: string): string {
  const light = new Map<string, string>()
  const dark = new Map<string, string>()
  for (const file of THEME_FILES) {
    const source = readFileSync(join(ROOT, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '')
    for (const [, selector, body] of source.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const into = /\.dark\s*$/.test(selector) ? dark : /(:root|@theme default)\s*$/.test(selector) ? light : null
      if (!into) continue
      for (const [, name, value] of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) into.set(name, value.replace(/\s+/g, ' ').trim())
    }
  }
  const wanted = new Set<string>()
  const want = (text: string) => {
    for (const [, name] of text.matchAll(/var\((--[\w-]+)/g)) {
      if (wanted.has(name)) continue
      if (!light.has(name)) throw new Error(`index.html uses ${name}, which no theme file defines`)
      wanted.add(name)
      want(light.get(name)!)
      want(dark.get(name) ?? '')
    }
  }
  want(css)
  const block = (values: Map<string, string>) =>
    [...wanted].filter(name => values.has(name)).map(name => `${name}:${values.get(name)}`).join(';')
  return `:root{${block(light)}}.dark{${block(dark)}}`
}

async function bundleBoot(mode: string, version: string): Promise<string> {
  const result = await build({
    root: ROOT, configFile: false, mode, logLevel: 'error', publicDir: false,
    define: { __APP_VERSION__: JSON.stringify(version) },
    build: { write: false, rollupOptions: { input: join(ROOT, 'src/boot/boot.ts'), output: { format: 'iife' } } },
  }) as Rolldown.RolldownOutput
  return result.output[0].code.trim().replaceAll('</script', '<\\/script')
}

/** Each preloaded page's own files: what it imports, minus what the app loads anyway. */
export function pageFiles(bundle: Rolldown.OutputBundle): [string, string[]][] {
  const chunks = Object.values(bundle).filter(file => file.type === 'chunk')
  const byName = new Map(chunks.map(chunk => [chunk.fileName, chunk]))
  const collect = (chunk: Rolldown.OutputChunk, files = new Set<string>()): Set<string> => {
    if (files.has(chunk.fileName)) return files
    files.add(chunk.fileName)
    for (const css of chunk.viteMetadata?.importedCss ?? []) files.add(css)
    for (const name of chunk.imports) {
      const next = byName.get(name)
      if (next) collect(next, files)
    }
    return files
  }
  const entry = chunks.find(chunk => chunk.isEntry)
  const loadedAnyway = entry ? collect(entry) : new Set<string>()
  return PRELOADED.map(([route, page]) => {
    const chunk = chunks.find(c => c.facadeModuleId?.endsWith(`/src/pages/${page}.tsx`))
    if (!chunk) throw new Error(`No file in this build for the page ${page}`)
    return [route, [...collect(chunk)].filter(file => !loadedAnyway.has(file)).map(file => `/${file}`)]
  })
}

export function bootPlugin(version: string): Plugin[] {
  let mode = 'production'
  let boot: Promise<string> | undefined
  return [
    {
      name: 'boot-frame',
      configResolved(config) { mode = config.mode },
      handleHotUpdate({ file }) { if (/\/src\/(boot|config|utils)\//.test(file)) boot = undefined },
      transformIndexHtml: {
        order: 'pre',
        async handler(html) {
          if (!html.includes('boot:script')) return html
          boot ??= bundleBoot(mode, version)
          const code = await boot
          const api = loadEnv(mode, ROOT, 'VITE_').VITE_API_BASE_URL || 'http://localhost:8000/api'
          const css = /<style>([\s\S]*?)<\/style>/.exec(html)![1]
          return html
            .replaceAll('boot:site', SITE_URL)
            .replace('<!-- boot:connect -->', () => /^https?:/.test(api) ? `<link rel="preconnect" href="${new URL(api).origin}" crossorigin />` : '')
            .replace('/* boot:theme */', () => themeFor(css))
            .replace('<!-- boot:script -->', () => `<script>${code}</script>`)
        },
      },
    },
    {
      name: 'boot-files',
      transformIndexHtml: {
        order: 'post',
        handler(html, { bundle }) {
          if (!html.includes('__PAGE_FILES__')) return html
          const files = bundle ? pageFiles(bundle as Rolldown.OutputBundle) : []
          const styles = [...html.matchAll(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g)].map(([, href]) =>
            `<link rel="preload" as="style" crossorigin href="${href}">\n    ` +
            // "print" is loaded but blocks nothing; it becomes a normal stylesheet on arrival.
            `<link rel="stylesheet" crossorigin href="${href}" media="print" data-main-styles onload="this.media='all'">`)
          return html
            .replace(/\s*<link rel="stylesheet"[^>]*>/g, '')
            .replace('__PAGE_FILES__', () => JSON.stringify(files))
            .replace('<!-- boot:styles -->', () => styles.join('\n    '))
        },
      },
    },
  ]
}
