// Writes src/ui/artifact-template.html: a one-file page with the site's theme,
// for pages made outside the app (Claude artifacts). Run: npm run artifact:template
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const ui = join(import.meta.dirname, '../src/ui')
const read = (name) => readFileSync(join(ui, name), 'utf8').trim()

export const buildTemplate = () => read('artifact-page.html')
  .replace('/*THEME*/', () => read('theme.css'))
  .replace('/*UI*/', () => read('ui.css')) + '\n'

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  writeFileSync(join(ui, 'artifact-template.html'), buildTemplate())
}
