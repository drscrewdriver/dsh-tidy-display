/** Which reader theme the page is in: a skin theme or the stock (no-skin) theme. */
export type ReaderTheme = 'skin' | 'stock';

/** Body attributes the host itself sets; they are not skin markers. */
const HOST_BODY_ATTRS = new Set(['data-ds-dark-theme']);

/** Known skin bodyAttr values (skin.json bodyAttr field). */
const KNOWN_SKIN_ATTRS = new Set(['data-dsh-maid-atelier']);

/**
 * Decide the reader theme from the body attributes and the page background.
 *
 * Order: a known skin attribute, then any non-host `data-dsh-*` attribute on
 * body, then a computed background image on body or html (wallpaper skins may
 * paint one without adding a body attribute), else the stock theme.
 */
export function themeOfBody(body: Element | null, view: Window | null): ReaderTheme {
  if (body === null) return 'stock';
  for (const attr of Array.from(body.attributes)) {
    if (KNOWN_SKIN_ATTRS.has(attr.name)) return 'skin';
    if (attr.name.startsWith('data-dsh-') && !HOST_BODY_ATTRS.has(attr.name)) return 'skin';
  }
  for (const el of [body, body.ownerDocument?.documentElement ?? null]) {
    if (el === null) continue;
    const bg = view?.getComputedStyle(el).backgroundImage ?? '';
    if (bg !== '' && bg !== 'none') return 'skin';
  }
  return 'stock';
}
