/**
 * Markdown syntax extensions this plugin ships: CJK-friendly asterisk strong
 * emphasis, TeX delimiter compatibility and KaTeX rendering.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromMarkdown } from 'mdast-util-from-markdown';
import { gfm } from 'micromark-extension-gfm';
import { gfmFromMarkdown } from 'mdast-util-gfm';
import { math } from 'micromark-extension-math';
import { mathFromMarkdown } from 'mdast-util-math';
import { cjkFriendlyStrong } from '../src/client/markdown/cjkFriendlyStrong.ts';
import { mathCompatibility } from '../src/client/markdown/mathCompatibility.ts';
import { renderTexToReact } from '../src/client/markdown/katex.tsx';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(fileURLToPath(import.meta.url), '..', '..');

const inlineTypes = (text: string, extensions: unknown[]) => {
  const tree = fromMarkdown(text, { extensions: extensions as never, mdastExtensions: [gfmFromMarkdown()] });
  return (tree.children[0]!.children as Array<{ type: string }>).map(node => node.type);
};

const mathTypes = (text: string) => {
  const tree = fromMarkdown(text, {
    extensions: [gfm(), mathCompatibility(), math()] as never,
    mdastExtensions: [gfmFromMarkdown(), mathFromMarkdown()],
  });
  const walk = (node: { type: string; children?: unknown[] }, out: string[]) => {
    out.push(node.type);
    for (const child of (node.children ?? []) as Array<{ type: string; children?: unknown[] }>) walk(child, out);
    return out;
  };
  return walk(tree as never, []);
};

test('CJK punctuation before a closing ** still forms strong emphasis', () => {
  const sample = '**"quoted"**中文';
  assert.deepEqual(inlineTypes(sample, [gfm()]), ['text'], 'stock CommonMark leaves it as text');
  assert.deepEqual(inlineTypes(sample, [gfm(), cjkFriendlyStrong()]), ['strong', 'text']);
  assert.deepEqual(inlineTypes('**重点)**中文', [gfm(), cjkFriendlyStrong()]), ['strong', 'text']);
});

test('the CJK extension overrides only the asterisk text construct', () => {
  const extension = cjkFriendlyStrong();
  const keys = Object.keys(extension.text as object);
  assert.equal(keys.length, 1);
  const construct = (extension.text as Record<string, unknown>)[keys[0]!] as { name: string; resolveAll: unknown };
  assert.equal(construct.name, 'cjkFriendlyAttention');
  assert.equal(typeof construct.resolveAll, 'function');
  assert.equal(extension.flow, undefined);
});

test('TeX delimiters parse through the math compatibility extension', () => {
  assert.deepEqual(mathTypes('a \\(x+1\\) b'), ['root', 'paragraph', 'text', 'inlineMath', 'text']);
  assert.deepEqual(mathTypes('$$a+b$$'), ['root', 'math']);
  assert.deepEqual(mathTypes('\\[a+b\\]'), ['root', 'math']);
  const extension = mathCompatibility();
  assert.equal(typeof (extension.flow as Record<string, unknown>)[92], 'object');
  assert.equal(typeof (extension.text as Record<string, unknown>)[92], 'object');
});

test('KaTeX renders TeX to an element tree and survives invalid source', () => {
  const globals = globalThis as Record<string, unknown>;
  const realParser = globals.DOMParser;
  const parsed: string[] = [];
  globals.DOMParser = class {
    parseFromString(html: string) {
      parsed.push(html);
      return { body: { childNodes: [] } };
    }
  };
  try {
    assert.deepEqual(renderTexToReact('x^2', false), []);
    assert.match(parsed[0]!, /katex/);
    assert.doesNotThrow(() => renderTexToReact('\\frac{1}', false));
    assert.match(parsed[1]!, /katex-error/, 'invalid TeX degrades to the error span');
    renderTexToReact('a+b', true);
    assert.match(parsed[2]!, /katex-display/);
  } finally {
    globals.DOMParser = realParser;
  }
});

test('MarkdownText keeps the settled and streaming render paths apart', () => {
  const source = readFileSync(join(ROOT, 'src', 'client', 'markdown', 'MarkdownText.tsx'), 'utf8');
  assert.match(source, /if \(!streaming\) \{/);
  assert.match(source, /return renderSettled\(text, codeLabels/);
  assert.match(source, /streamRef\.current = null/);
  assert.ok(source.includes('streaming'), 'the streaming path exists in the module');
});
