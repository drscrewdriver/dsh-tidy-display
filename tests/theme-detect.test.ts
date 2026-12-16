import assert from 'node:assert/strict';
import { test } from 'node:test';
import { themeOfBody } from '../src/client/theme-detect.js';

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
