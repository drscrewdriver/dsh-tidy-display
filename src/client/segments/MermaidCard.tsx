/**
 * Mermaid segment — a ```mermaid fence rendered as a diagram through the
 * official GenUI embed entry as a single `mermaid` node.
 *
 * Why route it through the spec pipeline instead of calling the engine here:
 * genui's `MermaidNode` already owns the whole contract this plugin would
 * otherwise re-implement — lazy IIFE load from this plugin's own asset route
 * (`setGenuiAssetBase`), viewport-gated rendering, theme-token invalidation,
 * the whitelisted diagram kinds, `assertSafeSvg` sanitization, the zoom
 * dialog and the i18n strings. `processGenuiSpec` accepts a one-node spec
 * (verified against the shipped guard), so a bare fence becomes exactly the
 * same node a ```dsh-ui card would carry — one render path, one chrome.
 *
 * `timeline` is handled BEFORE the engine, not by it: the vendored renderer
 * whitelists ten mermaid kinds and `timeline` is not one of them, so a
 * timeline fence used to throw inside the engine and land on the
 * "图表渲染失败，已显示源码" frame (see `mermaid-timeline.ts` for the full
 * diagnosis). GenUI's own native `timeline` node renders the same information
 * as a rail of dots, so the source is parsed into that node here and never
 * reaches the engine. A source the parser cannot represent losslessly still
 * takes the engine path below, unchanged.
 *
 * Degradation chain (never a blank frame, never a raw JS dump):
 * - guard rejects the node (empty/oversized body) → source `<pre>`;
 * - timeline source outside the lossless subset → engine path (unchanged);
 * - engine asset missing / 404 / kind not whitelisted → genui's own source
 *   frame + hint (its error state), which is also what a Reader stream shows
 *   before settle because the mdast path keeps the CodeBlock while streaming;
 * - React throw inside the block → GenUI ErrorBoundary, same as DshUiCard.
 *
 * No SegmentCard chrome by design: a diagram is self-describing, so a
 * "Mermaid 图" title bar would only add a header over every chart. The source
 * stays one fold away through the engine's own fallback.
 */
import { memo, useEffect } from 'react'
import { timeMermaidRender } from './render-timing.js'
import { parseMermaidTimeline } from './mermaid-timeline.js'
import { ErrorBoundary as GenuiErrorBoundary, GenuiBlock, processGenuiSpec } from '@changfenhuang/dsh-genui/embed'

export interface MermaidCardProps {
  /** Fence body (mdast code node value / host block text — fences stripped). */
  code: string
  /** Stable per-message-position key; doubles as the GenuiBlock stateKey. */
  segKey: string
  /** Render surface owning the mount (`reader:` / `native:`) — namespaced so
   * the two views never share persisted interaction state. */
  channel?: string
}

/** Source fallback: the guard refused the node, so nothing can render it. */
function MermaidSource({ code }: { code: string }) {
  return (
    <pre data-tidy-mermaid-source="">
      <code className="language-mermaid">{code}</code>
    </pre>
  )
}

export const MermaidCard = memo(function MermaidCard({ code, segKey, channel = 'reader' }: MermaidCardProps) {
  // Observation only (probe off by default → the call is a no-op and returns
  // before touching `performance`). Measures commit → next paint around the
  // GenuiBlock mount; the long-task observer in render-timing.ts carries the
  // actual main-thread blocking figure upstream #443 reports.
  useEffect(() => {
    const stop = timeMermaidRender(channel, segKey)
    let frame = 0
    const settle = () => { frame = 0; stop() }
    if (typeof requestAnimationFrame === 'function') frame = requestAnimationFrame(() => { frame = requestAnimationFrame(settle) })
    else settle()
    return () => {
      if (frame !== 0 && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frame)
      stop()
    }
  }, [channel, segKey])
  const source = String(code ?? '')
  if (source.trim() === '') return null

  // timeline first: it is the one kind the engine cannot render at all, and
  // the native node expresses it exactly. Anything the parser refuses falls
  // through to the engine untouched.
  const timeline = parseMermaidTimeline(source)
  if (timeline !== undefined) {
    const asTimeline = processGenuiSpec({
      // A mermaid `title` belongs to the diagram, which the native node has no
      // field for — a flat card carries it without adding elevation, so the
      // block still reads as a figure rather than a floating panel.
      items: [timeline.title === undefined
        ? { type: 'timeline', items: timeline.items }
        : { type: 'card', flat: true, title: timeline.title, items: [{ type: 'timeline', items: timeline.items }] }],
    })
    if (asTimeline.spec) {
      return (
        <div data-tidy-mermaid="" data-tidy-mermaid-kind="timeline" data-tidy-mermaid-channel={channel}>
          <GenuiErrorBoundary>
            <GenuiBlock spec={asTimeline.spec} stateKey={`${channel}:${segKey}`} />
          </GenuiErrorBoundary>
        </div>
      )
    }
  }

  const built = processGenuiSpec({ items: [{ type: 'mermaid', code: source }] })
  if (!built.spec) return <MermaidSource code={source} />
  return (
    <div data-tidy-mermaid="" data-tidy-mermaid-kind="engine" data-tidy-mermaid-channel={channel}>
      <GenuiErrorBoundary>
        <GenuiBlock spec={built.spec} stateKey={`${channel}:${segKey}`} />
      </GenuiErrorBoundary>
    </div>
  )
})
