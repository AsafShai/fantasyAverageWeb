import { useEffect, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react'
import { createNightStrip, type StripHandle, type StripInput } from './nightStrip'
import type { NightScatterRow } from './nightScatter'

export interface NightStripRef { focus(key: string): void }

function ZoomButton({ label, d, onClick }: { label: string; d: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} onClick={onClick}>
      <svg aria-hidden="true" width="17" height="17" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
    </button>
  )
}

/** React shell around the strip: owns the svg, the tooltip and the bar above them. */
export function NightStripChart({ ref, input, viewKey, onToggle, label, children }: {
  ref?: Ref<NightStripRef>
  input: StripInput<NightScatterRow>
  /** Changes with the stat and the filters: the view zooms back out. */
  viewKey: string
  onToggle: (key: string) => void
  /** What the chart shows, for screen readers. */
  label: string
  /** Shares the bar with the zoom buttons. */
  children?: ReactNode
}) {
  const svgRef = useRef<SVGSVGElement>(null)
  const tipRef = useRef<HTMLDivElement>(null)
  const strip = useRef<StripHandle<NightScatterRow> | null>(null)
  const toggle = useRef(onToggle)
  useEffect(() => { toggle.current = onToggle }, [onToggle])
  const [zoom, setZoom] = useState(1)
  const lastViewKey = useRef<string | null>(null)

  useEffect(() => {
    if (!svgRef.current || !tipRef.current) return
    strip.current = createNightStrip<NightScatterRow>(svgRef.current, tipRef.current, { onToggle: key => toggle.current(key), onZoom: setZoom })
    return () => {
      strip.current?.destroy()
      strip.current = null
      lastViewKey.current = null
    }
  }, [])
  useEffect(() => {
    strip.current?.update(input, lastViewKey.current !== viewKey)
    lastViewKey.current = viewKey
  }, [input, viewKey])
  useImperativeHandle(ref, () => ({ focus: key => strip.current?.focus(key) }), [])

  return (
    <div className="nm-strip relative">
      <div className="nm-bar">
        <div className="min-w-0 flex-1">{children}</div>
        <div className="nm-zoom">
          <ZoomButton label="Zoom out" d="M3 8h10" onClick={() => strip.current?.zoomBy(1 / 1.6)} />
          <span aria-live="polite">{zoom < 10 ? zoom.toFixed(1) : Math.round(zoom)}×</span>
          <ZoomButton label="Zoom in" d="M3 8h10M8 3v10" onClick={() => strip.current?.zoomBy(1.6)} />
          <ZoomButton label="Reset view" d="M2.5 8a5.5 5.5 0 1 0 1.8-4.1M2.5 2.5v3h3" onClick={() => strip.current?.reset()} />
        </div>
      </div>
      <svg ref={svgRef} className="sm-chart" role="img" aria-label={label} />
      <div className="sm-tip" ref={tipRef} hidden />
    </div>
  )
}
