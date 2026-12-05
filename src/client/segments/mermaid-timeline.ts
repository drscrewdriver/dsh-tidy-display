/**
 * Mermaid `timeline` → GenUI native `timeline` node — a source-level takeover.
 *
 * Why this exists: the vendored renderer (`@changfenhuang/dsh-genui`) gates
 * mermaid sources on a fixed kind whitelist in `mermaid-core.ts`
 * (`flowchart`/`graph`/`sequenceDiagram`/`classDiagram`/`stateDiagram`/
 * `gantt`/`pie`/`erDiagram`/`journey`/`gitGraph`). **`timeline` is not on it**,
 * so `renderMermaid` throws `mermaid kind 'timeline' is not allowed` and the
 * card degrades to "图表渲染失败，已显示源码" — a loaded engine that refuses one
 * of mermaid's own documented diagram types. Observed live on
 * session-3be579c6 / 2026-12-05 with a `timeline` fence describing the office
 * skill's evolution.
 *
 * The fix does NOT patch the third-party package (any edit under
 * `node_modules/` dies on the next install) and does NOT loosen the whitelist
 * blindly: GenUI already ships a **native** `timeline` component whose
 * rail-dot + title/time layout is exactly what a mermaid timeline draws. The
 * fence source is parsed here and re-emitted as that node, so the diagram
 * renders through the same `GenuiBlock` path as a ```dsh-ui card — one render
 * path, one chrome, zero engine involvement.
 *
 * Lossless-subset rule (the entire safety contract):
 * `parseMermaidTimeline` returns a value ONLY when the native timeline can
 * express the source without dropping or inventing information. Anything it
 * cannot prove — `section` grouping, per-event `:::class` styling, a
 * non-empty `timeline` head, an unparseable line, an unclosed frontmatter —
 * returns `undefined`, and the caller falls back to the engine path exactly as
 * before. A partial takeover is never better than the existing behaviour, so
 * the parser refuses rather than guesses.
 */

/** One rail entry — mirrors GenUI's `GenuiTimelineItem`. */
export interface MermaidTimelineEntry {
  /** The event text (mermaid's text after the period's `:`). */
  title: string
  /** The period tick (mermaid's text before the first `:`). */
  time?: string
  /** Unused today: mermaid timeline events carry no description field. */
  desc?: string
}

/** A fully parsed timeline, ready to become a GenUI `timeline` node. */
export interface MermaidTimeline {
  /** mermaid's `title <text>` line. */
  title?: string
  items: MermaidTimelineEntry[]
}

/** The head line must be exactly `timeline` — no direction/argument is legal
 *  in this diagram type, so a decorated head is not source we understand. */
const HEAD_RE = /^timeline\s*$/i

/** mermaid's `title <text>` statement. */
const TITLE_RE = /^title\s+(.+)$/i

/**
 * Strip YAML frontmatter and `%%{init}%%` directives, the two preambles that
 * may legally precede a diagram head. Theme-only by nature (they change
 * colours, never content), so dropping them loses nothing structural.
 * Returns `undefined` for an UNCLOSED preamble: half a directive is a source
 * we cannot claim to understand.
 */
function stripPreamble(text: string): string | undefined {
  let body = text.trim()
  for (let guard = 0; guard < 4; guard += 1) {
    if (body.startsWith('%%{')) {
      const close = body.indexOf('}%%')
      if (close === -1) return undefined
      body = body.slice(close + 3).trim()
      continue
    }
    if (body.startsWith('---')) {
      const close = body.indexOf('\n---', 3)
      if (close === -1) return undefined
      body = body.slice(close + 4).trim()
      continue
    }
    break
  }
  return body
}

/**
 * Parse a mermaid `timeline` source into native timeline data.
 * @param code - the fence body (fences already stripped by the caller).
 * @returns the parsed timeline, or `undefined` when the source is not a
 *   timeline this module can represent losslessly.
 */
export function parseMermaidTimeline(code: string): MermaidTimeline | undefined {
  const body = stripPreamble(String(code ?? ''))
  if (body === undefined) return undefined
  const lines = body.split(/\r?\n/)
  if (!HEAD_RE.test((lines[0] ?? '').trim())) return undefined

  let title: string | undefined
  const items: MermaidTimelineEntry[] = []

  for (const raw of lines.slice(1)) {
    const line = raw.trim()
    if (line === '') continue
    // `%%` comments carry no rendered content — dropping them is lossless.
    if (line.startsWith('%%')) continue
    // `section` is a grouping heading with no native equivalent; faking it as
    // a milestone would put a fake event on the rail. Refuse instead.
    if (/^section\b/i.test(line)) return undefined
    // Per-event/per-period class styling cannot be reproduced by the native
    // node, and silently dropping it would misrender the author's intent.
    if (line.includes(':::')) return undefined

    const titleMatch = TITLE_RE.exec(line)
    if (titleMatch !== null) {
      // A second title means the source used a feature (multi-section titles)
      // this parser does not model.
      if (title !== undefined) return undefined
      title = titleMatch[1].trim()
      continue
    }

    // mermaid splits a rail line on ':' — `period : event : event`. The
    // split is deliberately unconditional to stay bug-for-bug compatible
    // with the engine's own grammar rather than inventing a smarter one.
    const parts = line.split(':').map(part => part.trim())
    const period = parts.shift() ?? ''
    const events = parts.filter(part => part !== '')

    if (events.length === 0) {
      // A period with no event is still content (`2002` alone); keep it as a
      // title-only entry rather than dropping a line the author wrote.
      if (period === '') return undefined
      items.push({ title: period })
      continue
    }
    events.forEach((event, index) => {
      // Only the first event of a line owns the period tick: the others are
      // simultaneous milestones, and repeating the tick would draw the same
      // timestamp N times.
      items.push(index === 0 && period !== '' ? { title: event, time: period } : { title: event })
    })
  }

  if (items.length === 0) return undefined
  return title === undefined ? { items } : { title, items }
}
