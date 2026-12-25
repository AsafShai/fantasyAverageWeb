/** Column headings that are only a sign, in words. Screen readers skip them or spell them out. */
const WORDS: Record<string, string> = { '#': 'Rank', 'Δ': 'Change', '+/−': 'Plus-minus', '+/-': 'Plus-minus' }

/** The words for such a heading; undefined for one that reads well as it is. */
export const spokenSign = (heading: unknown) => (typeof heading === 'string' ? WORDS[heading] : undefined)
