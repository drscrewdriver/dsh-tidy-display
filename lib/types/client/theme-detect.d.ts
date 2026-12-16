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
/**
 * Subscribe to body/html attribute changes and report the theme after each.
 *
 * The initial theme is reported synchronously, so the reader root always
 * carries `data-reader-theme` even before any mutation happens. Toggling a skin
 * (adding or removing its body attribute) therefore takes effect without a
 * reload. Returns the disconnect function for React's effect cleanup.
 */
export declare function observeTheme(body: Element | null, view: Window | null, onChange: (theme: ReaderTheme) => void, ObserverCtor?: typeof MutationObserver | undefined): () => void;
//# sourceMappingURL=theme-detect.d.ts.map