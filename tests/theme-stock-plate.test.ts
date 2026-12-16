import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const css = readFileSync(resolve(root, 'src/client/Reader.module.css'), 'utf8');
const cssNoComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
const reader = readFileSync(resolve(root, 'src/client/Reader.tsx'), 'utf8');
const themeDetect = readFileSync(resolve(root, 'src/client/theme-detect.ts'), 'utf8');
const contextCss = readFileSync(resolve(root, 'src/client/native/ContextBody.module.css'), 'utf8');

/** The selector block that starts at `marker` and runs to its closing brace. */
function ruleBlock(marker: string): string {
  const start = cssNoComments.indexOf(marker);
  assert.ok(start >= 0, `missing stock selector: ${marker}`);
  const open = cssNoComments.indexOf('{', start);
  const close = cssNoComments.indexOf('}', open);
  assert.ok(open >= 0 && close > open, `unterminated rule for ${marker}`);
  return cssNoComments.slice(open + 1, close);
}

test('stock branch keeps the four reader plates on the official lightweight recipe', () => {
  const markers = [
    '[data-reader-theme=stock] .answer',
    '[data-reader-theme=stock] .processCommentary',
    '[data-reader-theme=stock] .processFrame > .toolActivity',
    '[data-reader-theme=stock] .reasonCard',
  ];
  for (const marker of markers) {
    const block = ruleBlock(marker);
    assert.match(block, /background:\s*var\(--dsw-alias-bg-layer-1\)/, `${marker} must use the layer-1 floor`);
    assert.match(block, /background-image:\s*none/, `${marker} must drop the page-base scrim`);
    assert.match(block, /border:\s*1px solid var\(--dsw-alias-border-l2\)/, `${marker} must use the thin border-l2`);
    assert.ok(!block.includes('color-mix') && !block.includes('76%'), `${marker} must not keep the 76% scrim`);
  }
});

test('Reader publishes the detected theme on its root', () => {
  assert.match(reader, /data-reader-theme=\{theme\}/);
  assert.match(reader, /themeOfBody\(/);
  assert.match(reader, /observeTheme\(/);
  assert.match(themeDetect, /new ObserverCtor\(/);
});

test('the undefined stock tokens are corrected', () => {
  assert.ok(!/var\(--dsw-alias-line-secondary\)/.test(contextCss), 'line-secondary has no stock fallback');
  assert.match(contextCss, /border-top: 1px solid var\(--dsw-alias-border-l2\)/);
  const wrapped = (css.match(/var\(--dsw-alias-state-warn-primary, var\(--dsw-alias-state-warning-primary, #d8862c\)\)/g) ?? []).length;
  const bare = (css.match(/var\(--dsw-alias-state-warning-primary/g) ?? []).length;
  assert.ok(wrapped > 0, 'stock warning token must be read through state-warn-primary first');
  assert.equal(bare, wrapped, 'every state-warning-primary use must sit inside the state-warn-primary fallback');
});
