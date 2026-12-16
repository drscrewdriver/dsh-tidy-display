/** Which reader theme the page is in: a skin theme or the stock (no-skin) theme. */
export type ReaderTheme = 'skin' | 'stock';
/**
 * Decide the reader theme from the body attributes and the page background.
 *
 * Order: a known skin attribute, then any non-host `data-dsh-*` attribute on
 * body, then a computed background image on body or html (wallpaper skins may
 * paint one without adding a body attribute), else the stock theme.
 */
export declare function themeOfBody(body: Element | null, view: Window | null): ReaderTheme;
//# sourceMappingURL=theme-detect.d.ts.map