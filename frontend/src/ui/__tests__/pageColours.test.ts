import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/*
 * Colours live in src/ui/theme.css, src/ui/tones.css and src/mobile/tokens.css.
 * Page CSS uses their names, so a page follows the theme and dark mode by itself.
 */
const SRC = join(__dirname, '..', '..')
const HOMES = ['ui/theme.css', 'ui/tones.css', 'mobile/tokens.css', 'components/share/', 'components/shootingMap/shootingMap.css']

const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' }).map(f => f.replaceAll('\\', '/'))
const css = files.filter(f => f.endsWith('.css')).map(name => ({
  name,
  // Comments out, line numbers kept.
  text: readFileSync(join(SRC, name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, c => c.replace(/[^\n]/g, ' ')),
}))

/** White on a coloured button, black and white with alpha (shadows, veils) and masks have no dark twin. */
const allowed = (line: string, colour: string) =>
  /^#(fff|ffffff)$/i.test(colour) || /^rgba?\(\s*(0[\s,]+0[\s,]+0|255[\s,]+255[\s,]+255)\b/.test(colour) || line.includes('mask-image')

describe('page CSS', () => {
  it('takes its colours from the theme', () => {
    const raw = css
      .filter(f => !HOMES.some(home => f.name.startsWith(home)))
      .flatMap(f => f.text.split('\n').flatMap((line, i) =>
        (line.match(/#[0-9a-f]{3,8}\b|(?:rgb|hsl)a?\([^)]*\)|var\(--color-[a-z]+-\d+\)/gi) ?? [])
          .filter(colour => !allowed(line, colour))
          .map(colour => `${f.name}:${i + 1} ${colour}`)))
    expect(raw).toEqual([])
  })

  it('uses only colour names that exist', () => {
    // Also the ones a component sets through its style.
    const texts = files.filter(f => /\.(css|tsx?)$/.test(f)).map(name => readFileSync(join(SRC, name), 'utf8'))
    const defined = new Set(texts.flatMap(t => t.match(/--(?:ui|mr|tone|trend|tc|tm)-[\w-]+(?=['"\]]*\s*:)/g) ?? []))
    const missing = css.flatMap(f =>
      [...f.text.matchAll(/var\((--(?:ui|mr|tone|trend|tc|tm)-[\w-]+)\)/g)].filter(m => !defined.has(m[1])).map(m => `${f.name} ${m[1]}`))
    expect(missing).toEqual([])
  })
})
