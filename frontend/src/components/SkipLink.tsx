export const MAIN_ID = 'main'

/** The first Tab stop of every page: jumps over the menus. Seen only while it has the keyboard's focus. */
export function SkipLink() {
  return (
    <a
      href={`#${MAIN_ID}`}
      onClick={event => {
        // No hash in the address: pages keep their state there.
        event.preventDefault()
        document.getElementById(MAIN_ID)?.focus()
      }}
      className="sr-only focus-visible:not-sr-only focus-visible:fixed! focus-visible:left-2 focus-visible:top-2 focus-visible:z-[200] focus-visible:rounded-md focus-visible:border focus-visible:border-line-strong focus-visible:bg-surface focus-visible:px-4 focus-visible:py-2 focus-visible:text-sm focus-visible:font-semibold focus-visible:text-ink focus-visible:shadow-lg"
    >
      Skip to content
    </a>
  )
}
