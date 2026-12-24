/**
 * Keeps all code on the shared look (src/ui/README.md).
 */
const HUES = 'gray|slate|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose'
const PROPS = 'bg|text|border(?:-[trblxy])?|ring|ring-offset|divide|outline|fill|stroke|from|via|to|placeholder|accent|decoration'
const START = '(?:^|[\\s:])!?'
const PALETTE = `${START}(?:${PROPS})-(?:${HUES})-\\d{2,3}`
const HEX = `${START}(?:${PROPS})-\\[#`
const SMALL = `/${START}text-\\[(?:(?:\\d|1[0-3])(?:\\.\\d+)?px|0?\\.\\d+rem)\\]/`
const COLOUR = `/(?:${PALETTE}|${HEX})/`

const colour = 'Use a colour name from src/ui/theme.css (bg-surface, text-muted, bg-accent ...), which also handles dark mode. Data colours belong in a *.tones.ts file next to the feature, or src/ui/tones.ts.'
const small = 'Small text sizes have names in src/ui/theme.css: text-compact (13px), text-xs (12px), text-2xs (11px), text-3xs (10px), text-4xs (9px), text-5xs (8px).'
const kit = (what) => `This redraws a look the kit has. Use ${what} from src/ui. See src/ui/README.md.`

/** An element whose own Tailwind classes match. A plain clickable row, or a feature's own CSS class, is fine. */
const styled = (tag, classes) => ['Literal[value', 'TemplateElement[value.raw'].map(
  (text) => `JSXOpeningElement[name.name=${tag}] > JSXAttribute[name.name='className'] ${text}=${classes}]`,
)
const BOX = '/(?:^|\\s)(?:border|bg-(?:accent|surface|sunken|inverse|track)[\\w-]*|shadow(?:-sm|-md)?)(?:\\s|$)/'
const ROUND = BOX.replace('(?:border|', '(?:border|rounded[\\w-]*|')
const TITLE = '/(?:^|\\s)text-(?:sm|base|lg|xl|\\dxl)(?:\\s|$)/'

/** Colours that mean data (positions, streaks, chart series), one file per set. New ones: name the file *.tones.ts. */
const PALETTES = [
  'src/utils/adp.ts',
  'src/utils/rosterScheduleTone.ts',
  'src/components/draft/positionColors.ts',
  'src/components/slotBalanceStyles.ts',
  'src/components/boomOrBust/marks.ts',
  'src/components/shooting/ShotChart.tsx',
  'src/**/*.tones.ts',
]

export default {
  files: ['src/**/*.{ts,tsx}'],
  ignores: [...PALETTES, 'src/ui/**', 'src/**/__tests__/**', 'src/**/*.test.*'],
  rules: {
    'no-restricted-syntax': [
      'error',
      { selector: `Literal[value=${COLOUR}]`, message: colour },
      { selector: `TemplateElement[value.raw=${COLOUR}]`, message: colour },
      { selector: `Literal[value=${SMALL}]`, message: small },
      { selector: `TemplateElement[value.raw=${SMALL}]`, message: small },
      ...styled("'button'", BOX).map((selector) => ({ selector, message: kit('Button, Toggle or MenuItem') })),
      ...styled("'select'", BOX).map((selector) => ({ selector, message: kit('Select') })),
      ...styled("'input'", ROUND).map((selector) => ({ selector, message: kit('TextInput, SearchInput or Checkbox') })),
      { selector: "JSXOpeningElement[name.name='input'] > JSXAttribute[name.name='type'] > Literal[value='checkbox']", message: kit('Checkbox') },
      ...styled('/^h[1-6]$/', TITLE).map((selector) => ({ selector, message: kit('Heading') })),
      { selector: "JSXAttribute[name.name='role'] > Literal[value='dialog']", message: kit('Dialog (BottomSheet on phone pages)') },
    ],
  },
}
