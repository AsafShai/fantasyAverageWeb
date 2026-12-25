/**
 * Recharts measures every tick label in one span on <body>, setting `textContent` each time. That swaps the
 * text node, and with the `:has()` rules in our styles each swap restyles most of the page: 1.8 s for the 231
 * labels of Rankings Over Time on a slow device. Recharts uses the span with this id if there is one, so it is
 * given one that rewrites a single text node instead: same text, same size. If a new version stops looking for
 * the id, charts still measure right, only slowly again.
 */
const ID = 'recharts_measurement_span'

export function addChartMeasureBox(): void {
  if (document.getElementById(ID)) return
  const span = document.createElement('span')
  span.id = ID
  span.setAttribute('aria-hidden', 'true')
  span.style.cssText = 'position:absolute;top:-20000px;left:0'
  const text = span.appendChild(document.createTextNode(''))
  Object.defineProperty(span, 'textContent', {
    get: () => text.data,
    set: (value: string) => { text.data = value },
  })
  document.body.appendChild(span)
}
