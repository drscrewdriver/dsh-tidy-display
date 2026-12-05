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
    title: string;
    /** The period tick (mermaid's text before the first `:`). */
    time?: string;
    /** Unused today: mermaid timeline events carry no description field. */
    desc?: string;
}
/** A fully parsed timeline, ready to become a GenUI `timeline` node. */
export interface MermaidTimeline {
    /** mermaid's `title <text>` line. */
    title?: string;
    items: MermaidTimelineEntry[];
}
/**
 * Parse a mermaid `timeline` source into native timeline data.
 * @param code - the fence body (fences already stripped by the caller).
 * @returns the parsed timeline, or `undefined` when the source is not a
 *   timeline this module can represent losslessly.
 */
export declare function parseMermaidTimeline(code: string): MermaidTimeline | undefined;
//# sourceMappingURL=mermaid-timeline.d.ts.map