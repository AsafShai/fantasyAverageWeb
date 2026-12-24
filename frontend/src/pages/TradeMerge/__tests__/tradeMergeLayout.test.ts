/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const css = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../tradeMerge.css'), 'utf8')

function rule(selector: string) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = css.match(new RegExp(`${escaped}\\s*\\{([^}]+)\\}`))
  return match?.[1] ?? ''
}

describe('Trade Analyzer layout', () => {
  it('stacks Who counts under the category table instead of a side column', () => {
    const grid = rule('.tm-rgrid')
    expect(grid).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\)\s*;/)
    expect(grid).not.toMatch(/310px/)
    expect(css).not.toMatch(/@media\s*\(min-width:\s*1101px\)\s*\{\s*\.tm-rgrid/)
    expect(rule('.tm-rgrid > *')).toMatch(/min-width:\s*0/)
    expect(rule('.tm-rtable')).toMatch(/min-width:\s*0/)
  })

  it('lets the read-only Gets source pill use the same width as the Sends destination', () => {
    const pill = rule('.tm-ftag')
    const dest = rule('.tm-dest')
    expect(dest).toMatch(/max-width:\s*min\(100%,\s*280px\)/)
    expect(pill).toMatch(/max-width:\s*min\(100%,\s*240px\)/)
    expect(pill).toMatch(/min-width:\s*0/)
    expect(pill).not.toMatch(/max-width:\s*160px/)
  })

  it('keeps checked phone tick boxes filled so the check stays visible', () => {
    const phoneBox = css.lastIndexOf('.tm-ph .tm-box')
    const phoneChecked = css.lastIndexOf('.tm-ph [aria-checked="true"] > .tm-box')
    expect(phoneChecked).toBeGreaterThan(phoneBox)
    expect(rule('.tm-ph [aria-checked="true"] > .tm-box,\n.tm-ph [aria-pressed="true"] > .tm-box')).toMatch(/background:\s*var\(--ui-accent\)/)
  })
})
