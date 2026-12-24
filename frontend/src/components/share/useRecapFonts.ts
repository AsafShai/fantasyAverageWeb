import { useEffect, useState } from 'react'

/**
 * The poster typefaces (see recapFonts.ts), loaded when a share menu opens so
 * they cost nothing before that. `settled` is true once they landed or failed:
 * a poster without them still goes out, in the system's condensed faces.
 */
export function useRecapFonts(onSettled?: () => void): { fontCss: string | undefined; settled: boolean } {
  const [fontCss, setFontCss] = useState<string | undefined>()
  const [settled, setSettled] = useState(false)
  useEffect(() => {
    let live = true
    import('./recapFonts')
      .then((fonts) => { if (live) setFontCss(fonts.RECAP_FONT_CSS) })
      .catch(() => undefined)
      .finally(() => {
        if (!live) return
        setSettled(true)
        onSettled?.()
      })
    return () => { live = false }
  }, [onSettled])
  return { fontCss, settled }
}
