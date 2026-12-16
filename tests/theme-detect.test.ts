import assert from 'node:assert/strict';
import { test } from 'node:test';
import { observeTheme, themeOfBody } from '../src/client/theme-detect.js';

/** Minimal fake body: an attributes list plus an ownerDocument html element. */
function fakePage(attrs: string[], bodyBg = 'none', htmlBg = 'none') {
  const html = { backgroundImage: htmlBg };
  const body = {
    attributes: attrs.map((name) => ({ name })),
    ownerDocument: { documentElement: html },
  };
  const view = {
    getComputedStyle: (el: unknown) => ({ backgroundImage: el === body ? bodyBg : htmlBg }),
  };
  return { body: body as unknown as Element, view: view as unknown as Window };
}

test('no skin attribute and no background image -> stock', () => {
  const { body, view } = fakePage([]);
  assert.equal(themeOfBody(body, view), 'stock');
});

test('the known maid-atelier body attribute -> skin', () => {
  const { body, view } = fakePage(['data-dsh-maid-atelier']);
  assert.equal(themeOfBody(body, view), 'skin');
});

test('any non-host data-dsh-* body attribute -> skin', () => {
  const { body, view } = fakePage(['data-dsh-some-other-skin']);
  assert.equal(themeOfBody(body, view), 'skin');
});

test('a computed background image on body or html -> skin', () => {
  const onBody = fakePage([], 'url("wallpaper.png")', 'none');
  assert.equal(themeOfBody(onBody.body, onBody.view), 'skin');
  const onHtml = fakePage([], 'none', 'url("wallpaper.png")');
  assert.equal(themeOfBody(onHtml.body, onHtml.view), 'skin');
});

test('the host dark-theme attribute alone -> stock', () => {
  const { body, view } = fakePage(['data-ds-dark-theme']);
  assert.equal(themeOfBody(body, view), 'stock');
});

test('no body -> stock', () => {
  assert.equal(themeOfBody(null, null), 'stock');
});

/** Fake MutationObserver: records observe/disconnect and lets a test fire the callback. */
class FakeObserver {
  static last: FakeObserver | null = null;
  targets: unknown[] = [];
  disconnected = false;
  constructor(private readonly callback: () => void) { FakeObserver.last = this; }
  observe(target: unknown): void { this.targets.push(target); }
  disconnect(): void { this.disconnected = true; }
  fire(): void { this.callback(); }
}

test('observeTheme follows body attribute toggles without a reload', () => {
  const attrs: { name: string }[] = [];
  const html = { backgroundImage: 'none' };
  const body = { attributes: attrs, ownerDocument: { documentElement: html } };
  const view = { getComputedStyle: () => ({ backgroundImage: 'none' }) };
  const seen: string[] = [];
  const off = observeTheme(body as unknown as Element, view as unknown as Window, (theme) => seen.push(theme), FakeObserver as unknown as typeof MutationObserver);
  const observer = FakeObserver.last as FakeObserver;
  assert.deepEqual(seen, ['stock']);
  assert.equal(observer.targets.length, 2, 'observes both body and html');
  attrs.push({ name: 'data-dsh-maid-atelier' });
  observer.fire();
  assert.deepEqual(seen, ['stock', 'skin']);
  attrs.splice(0, 1);
  observer.fire();
  assert.deepEqual(seen, ['stock', 'skin', 'stock']);
  off();
  assert.equal(observer.disconnected, true);
});

test('observeTheme reports stock once and is a no-op without a body or observer', () => {
  const seen: string[] = [];
  const off = observeTheme(null, null, (theme) => seen.push(theme), undefined);
  assert.deepEqual(seen, ['stock']);
  assert.equal(typeof off, 'function');
  off();
});
