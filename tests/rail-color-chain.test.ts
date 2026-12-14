/**
 * Message-rail colour chain (src/client/rail/colors.ts): rgba parsing, hue/light
 * resolution, auto-contrast correction and the guarded CSS variable writer.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  NAV_HUE_KEYS,
  NAV_HUE_LABELS,
  NAV_HUE_PREVIEW,
  NAV_LIGHT_KEYS,
  NAV_LIGHT_LABELS,
  applyNavColors,
  installRailColors,
  parseRgba,
  resolveNavColors,
} from '../src/client/rail/colors.ts';

const styleMap = new Map<string, string>();
const rootStyle = {
  getPropertyValue: (key: string) => styleMap.get(key) ?? '',
  setProperty: (key: string, value: string) => {
    styleMap.set(key, value);
  },
  removeProperty: (key: string) => {
    styleMap.delete(key);
  },
};
const tokens: Record<string, string> = {
  '--dsw-alias-state-business-primary': '#3b82f6',
  '--dsw-alias-label-caption': 'rgba(127,127,127,0.5)',
  '--dsw-alias-label-primary': '#222',
  '--dsw-alias-label-secondary': '#666',
  '--dsw-alias-bg-layer-3': 'rgba(255,255,255,0.9)',
};
(globalThis as Record<string, unknown>).document = {
  documentElement: { style: rootStyle },
  body: {},
};
(globalThis as Record<string, unknown>).getComputedStyle = () => ({
  backgroundColor: 'rgba(0,0,0,0)',
  getPropertyValue: (key: string) => tokens[key] ?? '',
});

const cfg = (over: Record<string, string> = {}) => ({
  navColor: 'auto',
  navColorCustom: '',
  navColorLight: 'l3',
  navAccent: 'auto',
  navAccentCustom: '',
  navAccentLight: 'l3',
  ...over,
});

test('parseRgba reads hex, comma and space rgba forms', () => {
  assert.deepEqual(parseRgba('#fff'), [255, 255, 255, 1]);
  assert.deepEqual(parseRgba('#0000ff'), [0, 0, 255, 1]);
  assert.deepEqual(parseRgba('rgba(255, 0, 0, 0.5)'), [255, 0, 0, 0.5]);
  assert.deepEqual(parseRgba('rgb(50% 0% 0%)'), [128, 0, 0, 1]);
  assert.deepEqual(parseRgba('rgb(0 0 0 / 50%)'), [0, 0, 0, 0.5]);
  assert.deepEqual(parseRgba('transparent'), [0, 0, 0, 0]);
  assert.equal(parseRgba('red'), null);
  assert.equal(parseRgba(''), null);
});

test('auto bar keeps the theme caption token, a hue picks its light step', () => {

  assert.equal(resolveNavColors(cfg(), null).bar, 'rgba(80,80,80,0.78)', 'no resolvable background keeps the corrective gray');
  assert.equal(resolveNavColors(cfg({ navColor: 'blue', navColorLight: 'l1' }), null).bar, '#93c5fd');
  assert.equal(resolveNavColors(cfg({ navColor: 'blue', navColorLight: 'l5' }), null).bar, '#1e40af');
  assert.equal(resolveNavColors(cfg({ navColor: 'blue', navColorLight: 'unknown' }), null).bar, '#3b82f6');
  assert.equal(resolveNavColors(cfg({ navColor: 'gray', navColorLight: 'l5' }), null).bar, 'rgba(20,20,20,0.92)');
  assert.equal(resolveNavColors(cfg({ navColor: 'purple' }), null).bar, 'rgba(127,127,127,0.5)', 'an unknown hue falls back to the caption token');
});

test('custom colours are validated and fall back to the auto answer', () => {
  assert.equal(resolveNavColors(cfg({ navColor: 'custom', navColorCustom: '#123456' }), null).bar, '#123456');
  assert.equal(resolveNavColors(cfg({ navColor: 'custom', navColorCustom: 'not-a-colour' }), null).bar, 'rgba(80,80,80,0.78)');
  assert.equal(resolveNavColors(cfg({ navAccent: 'custom', navAccentCustom: '#abcdef' }), null).hot, '#abcdef');
  assert.equal(resolveNavColors(cfg({ navAccent: 'custom', navAccentCustom: '' }), null).hot, '#3b82f6');
  assert.equal(resolveNavColors(cfg({ navAccent: 'auto' }), null).hot, '#3b82f6');
  assert.equal(resolveNavColors(cfg({ navAccent: 'red', navAccentLight: 'l2' }), null).hot, '#f87171');
});

test('hue and light metadata stay aligned with the palettes', () => {
  assert.deepEqual(NAV_HUE_KEYS, ['gray', 'black', 'white', 'blue', 'violet', 'cyan', 'green', 'orange', 'red']);
  assert.deepEqual(Object.keys(NAV_HUE_LABELS).sort(), [...NAV_HUE_KEYS].sort());
  assert.deepEqual(Object.keys(NAV_HUE_PREVIEW).sort(), [...NAV_HUE_KEYS].sort());
  assert.deepEqual([...NAV_LIGHT_KEYS], ['l1', 'l2', 'l3', 'l4', 'l5']);
  assert.deepEqual(NAV_HUE_LABELS, {
    gray: '灰', black: '黑', white: '白', blue: '蓝', violet: '紫',
    cyan: '青', green: '绿', orange: '橙', red: '红',
  });
  assert.deepEqual(NAV_HUE_PREVIEW, {
    gray: '#9e9e9e', black: '#111111', white: '#f5f5f5', blue: '#3b82f6', violet: '#8b5cf6',
    cyan: '#06b6d4', green: '#22c55e', orange: '#f97316', red: '#ef4444',
  });
  assert.deepEqual(NAV_LIGHT_LABELS, { l1: '极浅', l2: '浅', l3: '中', l4: '深', l5: '极深' });
});

test('applyNavColors writes the resolved pair into the root CSS variables', () => {
  styleMap.clear();
  applyNavColors(cfg({ navColor: 'green', navColorLight: 'l1' }), null);
  assert.equal(styleMap.get('--tidychat-nav-color'), '#86efac');
  assert.equal(styleMap.get('--tidychat-nav-color-hot'), '#3b82f6');
  const before = styleMap.get('--tidychat-nav-color');
  applyNavColors(cfg({ navColor: 'green', navColorLight: 'l1' }), null);
  assert.equal(styleMap.get('--tidychat-nav-color'), before, 'equal writes are skipped');
});

test('installRailColors runs once, follows the store and cleans up', () => {
  const intervals: Array<() => void> = [];
  const cleared: unknown[] = [];
  const observers: Array<{ observed: boolean; disconnected: boolean }> = [];
  const realSetInterval = globalThis.setInterval;
  const realClearInterval = globalThis.clearInterval;
  const realObserver = (globalThis as Record<string, unknown>).MutationObserver;
  (globalThis as Record<string, unknown>).setInterval = (fn: () => void) => {
    intervals.push(fn);
    return 7;
  };
  (globalThis as Record<string, unknown>).clearInterval = (id: unknown) => {
    cleared.push(id);
  };
  (globalThis as Record<string, unknown>).MutationObserver = class {
    record = { observed: false, disconnected: false };
    constructor() {
      observers.push(this.record);
    }
    observe() {
      this.record.observed = true;
    }
    disconnect() {
      this.record.disconnected = true;
    }
  };
  try {
    styleMap.clear();
    let listeners = 0;
    let snapshot = cfg({ navAccent: 'custom', navAccentCustom: '#010203' });
    let change: (() => void) | null = null;
    const off = installRailColors(
      {
        getSnapshot: () => snapshot,
        subscribe: (fn: () => void) => {
          listeners += 1;
          change = fn;
          return () => {
            listeners -= 1;
          };
        },
      },
      () => null,
    );
    assert.equal(styleMap.get('--tidychat-nav-color-hot'), '#010203');
    assert.equal(listeners, 1);
    assert.equal(observers[0]?.observed, true);
    snapshot = cfg({ navAccent: 'custom', navAccentCustom: '#040506' });
    change!();
    assert.equal(styleMap.get('--tidychat-nav-color-hot'), '#040506');
    off();
    assert.equal(listeners, 0);
    assert.deepEqual(cleared, [7]);
    assert.equal(observers[0]?.disconnected, true);
    assert.equal(intervals.length, 1);
  } finally {
    (globalThis as Record<string, unknown>).setInterval = realSetInterval;
    (globalThis as Record<string, unknown>).clearInterval = realClearInterval;
    (globalThis as Record<string, unknown>).MutationObserver = realObserver;
  }
});
