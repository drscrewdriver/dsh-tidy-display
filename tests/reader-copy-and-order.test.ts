/**
 * Reader copy tables, module-level pref snapshots, service soft-reads, the
 * line-neutral store engine, the GenUI plate and the star row.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  diffBlockLabels,
  markdownLabels,
  readBlockLabels,
  searchBlockLabels,
  terminalBlockLabels,
  truncatedJsonLabel,
  webBlockLabels,
} from '../src/client/primitive-labels.ts';
import {
  segmentPrefsSnapshot,
  setSegmentPrefsSnapshot,
} from '../src/client/segments/prefs-gate.ts';
import { safeSeat, softSvc } from '../src/client/soft-svc.ts';
import { createSnapshotStore, defineStore } from '../src/client/store-face.ts';
import { ensureGenuiPlateCss } from '../src/client/genui-plate.ts';
import { mountStarRow } from '../src/client/star-row-copy.ts';

const ROOT = join(fileURLToPath(import.meta.url), '..', '..');
const globals = globalThis as Record<string, unknown>;

test('primitive label tables render the documented strings', () => {
  assert.deepEqual(markdownLabels.code, { copyLabel: '复制', copiedLabel: '已复制' });
  assert.equal(readBlockLabels.window(1, 9), '显示 1 / 9 行');
  assert.equal(readBlockLabels.expand(4), '展开其余 4 行');
  assert.equal(terminalBlockLabels.commandLine(2), '命令第 2 行');
  assert.equal(terminalBlockLabels.signal('SIGINT'), '信号 SIGINT');
  assert.equal(terminalBlockLabels.exitCode(1), '退出码 1');
  assert.equal(terminalBlockLabels.noExitCode, '无退出码');
  assert.equal(searchBlockLabels.matchesSummary(3, 9, 2, false), '3 / 9 处匹配 · 2 个文件');
  assert.match(searchBlockLabels.matchesSummary(3, 9, 2, true), /结果已截断/);
  assert.equal(searchBlockLabels.pathsSummary(1, 2, false), '1 / 2 个路径');
  assert.equal(webBlockLabels.noResults, '没有结果');
  assert.equal(diffBlockLabels.collapse, '收起');
  assert.equal(webBlockLabels.markdown.code.copyLabel, '复制');
  assert.equal(truncatedJsonLabel(1234), '内容过长，已截断（共 1234 个字符）');
});

test('settings slot contract stays declared for the three settings surfaces', () => {
  const source = readFileSync(join(ROOT, 'src', 'client', 'settings-slots.ts'), 'utf8');
  assert.match(source, /'settings\.section': \{ kind: 'list'/);
  assert.match(source, /'dsh-family\.tab': \{ kind: 'list'/);
  assert.match(source, /'plugins\.bundle\.config': \{ kind: 'keyed'/);
  assert.match(source, /'tidy-display': SettingsCopyKey/);
});

test('segment prefs snapshot merges partial changes and keeps the rest', () => {
  const before = segmentPrefsSnapshot();
  assert.deepEqual(before, { segmentCards: true, cardCollapseDefault: true });
  setSegmentPrefsSnapshot({ segmentCards: false });
  assert.deepEqual(segmentPrefsSnapshot(), { segmentCards: false, cardCollapseDefault: true });
  setSegmentPrefsSnapshot({ cardCollapseDefault: false });
  assert.deepEqual(segmentPrefsSnapshot(), { segmentCards: false, cardCollapseDefault: false });
  setSegmentPrefsSnapshot({ segmentCards: true, cardCollapseDefault: true });
});

test('softSvc reads properties, tolerates strict proxies and falls back to ctx.get', () => {
  assert.deepEqual(softSvc({ slots: { a: 1 } }, 'slots'), { a: 1 });
  assert.deepEqual(softSvc({ locale: { b: 2 } }, 'locale'), { b: 2 });
  const strict = new Proxy({}, { get() { throw new Error('undeclared service'); } });
  assert.equal(softSvc(strict, 'anything'), undefined);
  assert.equal(softSvc({ get: (name: string) => (name === 'sessions' ? 'S' : undefined) }, 'sessions'), 'S');
  assert.equal(softSvc(null, 'sessions'), undefined);
});

test('safeSeat swallows a seat failure so one bad seat cannot fail the entry', () => {
  const warnings: string[] = [];
  const realWarn = console.warn;
  console.warn = (...args: unknown[]) => {
    warnings.push(args.map(String).join(' '));
  };
  try {
    let ran = false;
    safeSeat('reader', () => {
      ran = true;
    });
    assert.equal(ran, true);
    assert.doesNotThrow(() => safeSeat('turnTail', () => {
      throw new Error('seat missing');
    }));
    assert.equal(warnings.length, 1);
    assert.match(warnings[0]!, /turnTail/);
  } finally {
    console.warn = realWarn;
  }
});

test('the sheet store writes drafts through actions and notifies subscribers', () => {
  const map = new Map<string, string>();
  globals.localStorage = {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
  try {
    const handle = defineStore({
      init: () => ({ count: 0 }),
      persist: 'dsh.test.v1',
      actions: {
        bump: (draft: { count: number }, by: number) => {
          draft.count += by;
        },
      },
    });
    const instance = handle.create('scope');
    let notifications = 0;
    const off = instance.subscribe(() => {
      notifications += 1;
    });
    const before = instance.getSnapshot();
    instance.actions.bump(2);
    assert.equal(instance.getSnapshot().count, 2);
    assert.equal(before.count, 0, 'actions work on a cloned draft');
    assert.equal(notifications, 1);
    assert.equal(map.get('dsh.test.v1.scope')!, JSON.stringify({ count: 2 }));
    off();
    map.set('dsh.test.v1.corrupt', '{not json');
    const fresh = handle.create('corrupt');
    assert.equal(fresh.getSnapshot().count, 0, 'corrupt persistence resets to init');
    fresh.clearPersisted();
    assert.equal(map.has('dsh.test.v1.corrupt'), false);
  } finally {
    delete globals.localStorage;
  }
});

test('createSnapshotStore exposes set/update with subscribers', () => {
  const store = createSnapshotStore({ n: 1 });
  const seen: number[] = [];
  const off = store.subscribe(() => seen.push(store.getSnapshot().n));
  store.update(draft => {
    draft.n += 1;
  });
  assert.equal(store.getSnapshot().n, 2);
  store.set({ n: 5 });
  assert.equal(store.getSnapshot().n, 5);
  assert.deepEqual(seen, [2, 5]);
  off();
  store.set({ n: 6 });
  assert.deepEqual(seen, [2, 5]);
});

test('the GenUI plate injects one style sheet with the bubble exemption', () => {
  const appended: Array<{ textContent: string; id?: string }> = [];
  globals.document = {
    createElement: (tag: string) => ({ tag, textContent: '', id: '' }),
    head: {
      appendChild: (node: { textContent: string }) => {
        appended.push(node);
        return node;
      },
    },
  };
  try {
    ensureGenuiPlateCss();
    ensureGenuiPlateCss();
    assert.equal(appended.length, 1, 'injected once per client');
    const css = appended[0]!.textContent;
    assert.match(css, /\.genui-dom-fence, \.tidy-dom-fence/);
    assert.match(css, /\[data-reader-answer\] \.genui-dom-fence/);
    assert.match(css, /var\(--dsw-alias-bg-layer-1/);
  } finally {
    delete globals.document;
  }
});

test('mountStarRow builds the repo link once and reuses its style', () => {
  const styleNodes: Array<{ id: string; textContent: string }> = [];
  const styleIndex = new Map<string, { id: string; textContent: string }>();
  const appends: unknown[] = [];
  const makeEl = (tag: string) => {
    const el = {
      tag,
      children: [] as Array<Record<string, unknown>>,
      dataset: {} as Record<string, string>,
      attrs: {} as Record<string, string>,
      className: '',
      href: '',
      target: '',
      rel: '',
      id: '',
      textContent: '',
      appendChild(child: Record<string, unknown>) {
        this.children.push(child);
        return child;
      },
      setAttribute(name: string, value: string) {
        this.attrs[name] = value;
      },
      addEventListener() {},
      removeEventListener() {},
      querySelector() {
        return null;
      },
      replaceChild() {},
      parentNode: null as unknown,
    };
    return el;
  };
  globals.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  globals.window = {
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    localStorage: globals.localStorage,
    requestAnimationFrame: (fn: () => void) => {
      fn();
      return 0;
    },
    cancelAnimationFrame: () => {},
  };
  const doc = {
    getElementById: (id: string) => styleIndex.get(id) ?? null,
    createElement: (tag: string) => makeEl(tag),
    createElementNS: (_ns: string, tag: string) => makeEl(tag),
    head: {
      appendChild: (node: { id: string; textContent: string }) => {
        if (node.id) {
          styleNodes.push(node);
          styleIndex.set(node.id, node);
        }
        appends.push(node);
        return node;
      },
    },
  };
  try {
    const first = mountStarRow(doc as never) as unknown as Record<string, unknown>;
    const stylesAfterFirst = styleNodes.length;
    const second = mountStarRow(doc as never) as unknown as Record<string, unknown>;
    assert.ok(stylesAfterFirst >= 1, 'the style sheet is injected on the first mount');
    assert.equal(styleNodes.length, stylesAfterFirst, 'a second mount reuses the injected sheet');
    const collect = (node: Record<string, unknown>, out: Array<Record<string, unknown>>) => {
      out.push(node);
      for (const child of (node.children ?? []) as Array<Record<string, unknown>>) collect(child, out);
      return out;
    };
    const nodes = [...collect(first, []), ...collect(second, [])];
    assert.equal(new Set(styleNodes.map(node => node.id)).size, styleNodes.length, 'each style id appears once');
    const repoLinks = nodes.filter(node => typeof node.href === 'string' && String(node.href).startsWith('https://github.com/drscrewdriver/dsh-tidy-display'));
    assert.ok(repoLinks.length > 0, 'the row links to the plugin repository');
    assert.ok(repoLinks.some(node => node.target === '_blank'), 'links open a new tab');
    assert.ok(repoLinks.some(node => /noreferrer/.test(String(node.rel))), 'links are rel=noreferrer');
    assert.ok(nodes.some(node => /dsh-star/.test(String(node.className))), 'the row uses the dsh-star class family');
    assert.ok(nodes.some(node => /^v\d+\.\d+\.\d+/.test(String(node.textContent ?? ''))), 'the row prints the plugin version');
  } finally {
    delete globals.window;
    delete globals.localStorage;
  }
});
