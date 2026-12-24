# The site's look

One theme and one set of components. New pages use these, so they look like the rest
of the site in light and dark without extra work.

- See everything: `npm run dev`, then `/kit.html` (desktop) and `/mobile-kit.html` (phone).
- Import from `src/ui`: `import { Button, Card, Heading } from '../ui'`.

## A new page

1. Desktop: copy `kit/ExamplePage.tsx` (title, filter, loading and error, card, search, sorted table). It is shown at the end of `/kit.html`.
2. Phone: build it under `.mr-root` from the phone column of the table below; `/mobile-kit.html` shows the parts.
3. Need a look the kit lacks? Add it to `src/ui` and to `kit/Kit.tsx`, then use it. Do not write it in the page.
4. `npm run lint` and `npm test` name what to use instead when something is off.

## Rules

1. **Colours have names.** `src/ui/theme.css` lists them with their light and dark value.
   Write `bg-surface`, `text-muted`, `border-line`, `bg-accent`, `text-good`. Do not write
   `bg-white`, `text-gray-500`, hex values, or a `dark:` colour.
2. **Use the components** instead of raw `button`, `select`, `h1`–`h4` and dialogs.
3. **`className` is for layout and small adjustments.** It wins over the component's look.
   If you repeat the same adjustment three times, add a `look` or `size` to the component.
4. **Data colours** (positions, chart series, shot heat) are not theme colours. Keep each set
   in a `*.tones.ts` file next to its feature, or in `src/ui/tones.ts` when two features share it.
   Colours a stylesheet needs are in `tones.css` (`--tone-*`, `--trend-*`); chart lines are in `series.tones.ts`.
   A page's own CSS file has no raw colours: a test checks it.
5. **Phone and desktop look different on purpose.** Phone pages live under `.mr-root` and use
   `src/mobile/tokens.css` (`--mr-*`). Do not bring that look to desktop.

6. **Text sizes have names too**: `text-base`, `text-sm` (14px), `text-compact` (13px), `text-xs` (12px), `text-2xs` (11px),
   `text-3xs` (10px), `text-4xs` (9px), `text-5xs` (8px).
7. **No new stylesheet and no raw `<table>`** in a page. `__tests__/newCode.test.ts` lists the old ones; the list only gets shorter.

`npm run lint` fails on anything that breaks rules 1, 2 and 6, `npm test` on 7.

## Which colour

| For | Use |
| --- | --- |
| Headings, key numbers | `text-ink` |
| Body text, strong to quiet | `text-ink-2`, `text-ink-3`, `text-ink-4` |
| Captions, column headers | `text-muted`, then `text-faint` |
| Card, panel, menu | `bg-surface` + `border-line` |
| Area inside a card, row hover | `bg-sunken`, stronger `bg-sunken-2` |
| Quiet area with its own content | `bg-well` |
| Selected or current row | `bg-selected`, outline `border-line-blue-strong` |
| Bar that content scrolls under | `bg-overlay` |
| Table header row | `bg-table-head` |
| Main action, selected | `bg-accent`, `hover:bg-accent-hover` |
| Links | `text-link` |
| Second accent (hidden scores, comparison) | `bg-alt`, `text-alt-ink` |
| Good and bad numbers | `text-good`, `text-bad` |
| Errors, warnings | `text-danger`, `text-warning` |
| Badges | `bg-chip-red text-on-chip-red` (also blue, green, amber…) |

## Which component

| Need | Desktop | Phone |
| --- | --- | --- |
| Action | `Button` (`variant`, `size`; `plain` when it brings its own colours); a link: `buttonClass()` | `PhoneButton` |
| Pick one of a few | `Toggle`, inside `Tray` for the grey box | `Segmented`, `Chip` |
| Dropdown row | `MenuItem` | `SelectSheet` |
| Field | `Select`, `TextInput` | `ChipSelect`, `FilterSearchInput` |
| Search | `SearchInput` | `FilterSearchInput` |
| Tick box | `Checkbox` | `Checkbox` |
| Panel | `Card` | `PhoneCard` |
| Title | `Heading` (`as`, `size`, `brand`) | `.mr-h1` |
| Window over the page | `Dialog` (`look`, `size`) | `BottomSheet` + `useSheetHistory` |
| Small window next to its button | `Popover` | `BottomSheet` |
| On/off switch | `SwitchTrack` inside a `role="switch"` button | same |
| Button that opens your own list | `SelectButton` | `ChipSelect` |
| Table | `Table` with plain `th`/`td`, `SortHeader` for sorting | `DataTable` |
| Label over a number | `StatTile` | `StatTile` |
| Tinted message | `Notice` | `Notice` |
| Loading, failed | `components/LoadingSpinner`, `components/ErrorMessage` | same |
| What does this number mean | `components/InfoTip` | same |

## Pages outside the app (Claude artifacts)

Start from `artifact-template.html`: one file with this theme and these looks (`ui-btn`, `ui-card`,
`ui-table`…), light and dark, and a sample body to replace. It is generated: after changing
`theme.css`, `ui.css` or `artifact-page.html`, run `npm run artifact:template` (a test reminds you).

## Files

- `theme.css`: colours and shadows. `tones.css`: data colours. `ui.css`: how each desktop component looks.
- `useClickAway`: closes your own popup on an outside press or Escape. `SearchMenu`: a searchable list of teams or players.
- `hooks/useDateRangeFilter`: from–to fields with quick ranges and their check.
- `components/minigames/MinigamePage`: the frame of every minigame.
- One file per component. A new one is exported from `index.ts` and shown in `kit/Kit.tsx`.
