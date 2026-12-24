/** The app's stylesheets in a built index.html (scripts/bootPlugin.ts); the dev server has none. */
export const MAIN_STYLES = 'link[data-main-styles]'

/**
 * Resolves when they all apply. One that fails never does: the app would come
 * up unstyled, so the boot script's "something went wrong" stays instead.
 */
export function mainStylesLoaded(doc: Document = document): Promise<unknown> {
  const pending = [...doc.querySelectorAll<HTMLLinkElement>(MAIN_STYLES)].filter(link => link.media === 'print')
  return Promise.all(pending.map(link => new Promise(done => link.addEventListener('load', done, { once: true }))))
}
