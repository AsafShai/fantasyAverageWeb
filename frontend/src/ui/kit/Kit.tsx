import { useEffect, useState, type ReactNode } from 'react'
import { Button, Card, Checkbox, Dialog, Heading, MenuItem, Notice, Popover, SearchInput, Select, SelectButton, SortHeader, StatTile, SwitchTrack, Table, TextInput, Toggle, Tray } from '..'
import ExamplePage from './ExamplePage'

const COLOURS: Record<string, string[]> = {
  Text: ['ink', 'ink-2', 'ink-3', 'ink-4', 'muted', 'faint', 'ghost', 'link', 'link-strong'],
  Surfaces: ['surface', 'sunken', 'sunken-2', 'field', 'table-head', 'track', 'track-2', 'track-3', 'mark', 'well', 'tray', 'selected', 'highlight', 'overlay', 'inverse'],
  Lines: ['line', 'line-soft', 'line-strong', 'line-card', 'line-blue', 'line-blue-strong', 'line-indigo', 'line-amber', 'line-emerald', 'line-red', 'line-rose'],
  Actions: ['accent', 'accent-hover', 'accent-bright', 'focus', 'alt', 'alt-ink', 'brand-from', 'brand-to'],
  'Good and bad': ['good', 'good-strong', 'good-solid', 'bad', 'bad-strong', 'bad-solid', 'success', 'success-strong', 'success-solid', 'caution', 'caution-strong', 'warning', 'warning-strong', 'danger', 'danger-strong', 'danger-solid'],
  Tints: ['tint-blue', 'tint-indigo', 'tint-emerald', 'tint-amber', 'tint-orange', 'tint-red', 'tint-rose', 'tint-gray'],
  Chips: ['chip-blue', 'chip-green', 'chip-emerald', 'chip-yellow', 'chip-amber', 'chip-orange', 'chip-red', 'chip-rose', 'chip-indigo'],
}
const SMALL_TEXT = ['text-sm', 'text-compact', 'text-xs', 'text-2xs', 'text-3xs', 'text-4xs', 'text-5xs']
const EXAMPLE = [{ id: 1, team: 'Team Ash', points: 71, change: 3 }, { id: 2, team: 'Team Birch', points: 64.5, change: -2 }]
const TEAMS = [['Team Ash', 71], ['Team Birch', 64.5], ['Team Cedar', 58]] as const

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card as="section" className="p-4 sm:p-6">
      <Heading size="card" className="mb-3">{title}</Heading>
      <div className="flex flex-wrap items-center gap-3 text-sm text-ink-3">{children}</div>
    </Card>
  )
}

/** Dev-only page with every desktop kit component (/kit.html). */
export default function Kit() {
  const [dark, setDark] = useState(() => new URLSearchParams(window.location.search).get('dark') === '1')
  const [option, setOption] = useState('Season')
  const [dir, setDir] = useState<'asc' | 'desc'>('desc')
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  useEffect(() => { document.documentElement.classList.toggle('dark', dark) }, [dark])

  const options = (look: 'joined' | 'outline' | 'tray' | 'tabs' | 'pill', className: string) => ['Season', '7 days', '15 days'].map(o => (
    <Toggle key={o} look={look} on={option === o} onClick={() => setOption(o)} className={className}>{o}</Toggle>
  ))
  const rows = dir === 'desc' ? TEAMS : [...TEAMS].reverse()

  return (
    <div className="min-h-screen p-4 sm:p-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex items-center justify-between">
          <Heading as="h1" size="hero" brand>Site kit</Heading>
          <Button variant="outline" size="sm" onClick={() => setDark(d => !d)}>{dark ? 'Light' : 'Dark'}</Button>
        </div>

        <Block title="Colours (theme.css)">
          {Object.entries(COLOURS).map(([group, names]) => (
            <div key={group} className="w-full">
              <Heading as="h3" size="label" className="mb-2">{group}</Heading>
              <div className="flex flex-wrap gap-2">
                {names.map(name => (
                  <div key={name} className="w-24 text-2xs">
                    <div className="h-10 rounded-md border border-line" style={{ background: `var(--ui-${name})` }} />
                    {name}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </Block>

        <Block title="Heading">
          {(['hero', 'page', 'section', 'card', 'base', 'small', 'label'] as const).map(size => (
            <Heading key={size} as="h3" size={size}>{size}</Heading>
          ))}
        </Block>

        <Block title="Small text">
          {SMALL_TEXT.map(size => <span key={size} className={size}>{size}</span>)}
        </Block>

        <Block title="Button: variant">
          {(['primary', 'outline', 'raised', 'ghost', 'danger', 'link', 'plain'] as const).map(variant => (
            <Button key={variant} variant={variant} size="md">{variant}</Button>
          ))}
          <Button variant="primary" size="md" disabled>disabled</Button>
        </Block>
        <Block title="Button: size">
          {(['xs', 'sm', 'md', 'lg', 'touch'] as const).map(size => (
            <Button key={size} variant="outline" size={size}>{size}</Button>
          ))}
        </Block>

        <Block title="Toggle">
          <div className="flex overflow-hidden rounded-md border border-line-strong">{options('joined', 'px-3 py-1.5')}</div>
          <Tray className="flex gap-1">{options('tray', 'px-3 py-1.5 font-medium')}</Tray>
          <div className="flex gap-1">{options('outline', '')}</div>
          <div className="flex gap-1">{options('tabs', 'px-3 py-1.5 font-medium')}</div>
          <div className="flex gap-1">{options('pill', '')}</div>
        </Block>

        <Block title="Fields and menu">
          <Select aria-label="Team"><option>All teams</option><option>Team Ash</option></Select>
          <TextInput placeholder="Search a player" aria-label="Search" />
          <SearchInput value={search} onChange={setSearch} label="Search players" placeholder="Search players…" className="w-60" />
          <label className="flex items-center gap-2"><Checkbox defaultChecked className="h-4 w-4" />Count</label>
          <SelectButton>All positions ▾</SelectButton>
          <SelectButton active>Guards ▾</SelectButton>
          <div className="w-48 rounded-md border border-line bg-surface py-1 shadow-lg">
            <MenuItem on>Team Ash</MenuItem>
            <MenuItem>Team Birch</MenuItem>
          </div>
        </Block>

        <Block title="Card">
          {(['panel', 'raised', 'soft', 'outlined'] as const).map(look => <Card key={look} look={look} className="p-4">{look}</Card>)}
        </Block>

        <Block title="Table with sorting">
          {(['md', 'xl'] as const).map(size => (
            <Table key={size} size={size} lines pinned boxClassName="rounded-lg border border-line">
              <thead>
                <tr>
                  <th>Team</th>
                  <SortHeader active dir={dir} align="right" onSort={() => setDir(d => (d === 'asc' ? 'desc' : 'asc'))}>Points</SortHeader>
                </tr>
              </thead>
              <tbody>
                {rows.map(([team, points]) => (
                  <tr key={team}>
                    <td className="text-ink">{team}</td>
                    <td className="text-right tabular-nums">{points}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ))}
        </Block>

        <Block title="Switch and popover">
          {(['sm', 'md'] as const).map(size => (
            <button key={size} type="button" role="switch" aria-checked={dark} aria-label={`Dark mode, ${size}`} onClick={() => setDark(d => !d)}>
              <SwitchTrack on={dark} size={size} />
            </button>
          ))}
          <Popover aria-label="Example">Opens next to its button.</Popover>
        </Block>

        <Block title="Stat tiles, notices and dialog">
          <StatTile label="PTS" value="27.4" sub="+2.1" />
          <StatTile label="REB" value="8.0" className="text-good" />
          <Notice>Something the reader should know.</Notice>
          <Notice tone="info">Extra context.</Notice>
          <Button variant="outline" size="sm" onClick={() => setOpen(true)}>Open dialog</Button>
        </Block>

        <Heading as="h2" size="section">A page to copy (ExamplePage.tsx)</Heading>
        <ExamplePage data={EXAMPLE} isLoading={false} />
      </div>
      {open && (
        <Dialog labelledBy="kit-dialog" onClose={() => setOpen(false)}>
          <Heading id="kit-dialog">Dialog</Heading>
          <p className="my-3 text-sm text-ink-3">Closes on Escape or a click outside.</p>
          <Button variant="primary" size="md" onClick={() => setOpen(false)}>Done</Button>
        </Dialog>
      )}
    </div>
  )
}
