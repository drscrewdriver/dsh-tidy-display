/**
 * Host config surface: the schemastery entry schema (src/config.ts), the shared
 * field metadata (src/reader-prefs.ts), the two-way config bridge and the
 * Plugins-page card registration.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Config } from '../src/config.ts';
import { READER_CONFIG_FIELDS, READER_CONFIG_DEFAULTS } from '../src/reader-prefs.ts';
import { installConfigBridge } from '../src/client/config-bridge.ts';
import { installPluginConfigCard } from '../src/client/config-card.tsx';

type Field = (typeof READER_CONFIG_FIELDS)[number];

function makePrefs(initial: Record<string, unknown>) {
  let snap: Record<string, unknown> = { ...initial };
  const listeners = new Set<() => void>();
  const calls: Array<[string, unknown]> = [];
  const actions: Record<string, (value: never) => void> = {};
  for (const field of READER_CONFIG_FIELDS) {
    const action = 'set' + field[0]!.toUpperCase() + field.slice(1);
    actions[action] = ((value: unknown) => {
      calls.push([field, value]);
    }) as never;
  }
  return {
    calls,
    actions,
    getSnapshot: () => snap,
    subscribe: (fn: () => void) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    setStore(next: Record<string, unknown>) {
      snap = { ...snap, ...next };
      for (const fn of [...listeners]) fn();
    },
    listenerCount: () => listeners.size,
  };
}

function makeForm(value: Partial<Record<Field, unknown>> | undefined, writable = true) {
  const listeners = new Set<() => void>();
  const writes: Array<[string, unknown]> = [];
  const form = {
    getSnapshot: () => ({ status: 'ready' as const, value, writable }),
    subscribe: (fn: () => void) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    set: async (field: string, next: unknown) => {
      writes.push([field, next]);
      return true;
    },
  };
  return {
    writes,
    form,
    emit() {
      for (const fn of [...listeners]) fn();
    },
    listenerCount: () => listeners.size,
  };
}

function makeCtx(configForms: unknown, disposers: Array<() => void>) {
  return {
    get: (name: string) => (name === 'configForms' ? configForms : undefined),
    effect: (fn: () => () => void) => {
      disposers.push(fn());
    },
  } as never;
}

test('config schema declares every shared default on its own field', () => {
  const schema = (Config as unknown as {
    toJSON: () => {
      uid: number;
      refs: Record<string, { type?: string; meta?: { default?: unknown; volatile?: boolean }; dict?: Record<string, number> }>;
    };
  }).toJSON();
  const rootRef = schema.refs[String(schema.uid)]!;
  assert.equal(rootRef.type, 'object');
  assert.deepEqual(Object.keys(rootRef.dict!), [...READER_CONFIG_FIELDS]);
  assert.deepEqual(Object.keys(READER_CONFIG_DEFAULTS), [...READER_CONFIG_FIELDS]);
  for (const [field, refIndex] of Object.entries(rootRef.dict!)) {
    const ref = schema.refs[String(refIndex)]!;
    assert.deepEqual(ref.meta?.default, READER_CONFIG_DEFAULTS[field as Field], field + ' default drifted');
    assert.equal(ref.meta?.volatile, true, field + ' must stay live-editable for the config form');
  }
});

test('config schema validates enum ranges before the host sees a value', () => {
  assert.doesNotThrow(() => Config({ foldIntensity: 0 }));
  assert.doesNotThrow(() => Config({ foldIntensity: 2 }));
  assert.doesNotThrow(() => Config({ renderMode: 'delegate' }));
  assert.throws(() => Config({ foldIntensity: 3 }), /foldIntensity/);
  assert.throws(() => Config({ railSide: 'up' }), /railSide/);
  assert.throws(() => Config({ railColor: 'rainbow' }), /railColor/);
});

test('config bridge pushes store edits into the ready form', () => {
  const prefs = makePrefs({ ...READER_CONFIG_DEFAULTS });
  const live = makeForm({ ...READER_CONFIG_DEFAULTS });
  installConfigBridge(makeCtx({ get: () => live.form }, []), prefs as never);
  assert.equal(live.writes.length, 0, 'an unchanged store must not write the form');
  prefs.setStore({ motion: false });
  assert.deepEqual(live.writes, [['motion', false]]);
  assert.equal(prefs.listenerCount(), 1);
});

test('config bridge applies form snapshots back into the store', () => {
  const prefs = makePrefs({ ...READER_CONFIG_DEFAULTS });
  const live = makeForm({ ...READER_CONFIG_DEFAULTS, railSide: 'right' });
  installConfigBridge(makeCtx({ get: () => live.form }, []), prefs as never);
  assert.deepEqual(prefs.calls, [['railSide', 'right']]);
});

test('config bridge migration adopts a non-default store value once', () => {
  const prefs = makePrefs({ ...READER_CONFIG_DEFAULTS, bubbles: false });
  const live = makeForm({ railSide: 'left' });
  installConfigBridge(makeCtx({ get: () => live.form }, []), prefs as never);
  assert.deepEqual(live.writes, [['bubbles', false]], 'non-default store value migrates');
  live.emit();
  live.emit();
  assert.deepEqual(live.writes, [['bubbles', false]], 'migration is idempotent');
});

test('config bridge is a no-op on hosts without the configForms service', () => {
  const prefs = makePrefs({ ...READER_CONFIG_DEFAULTS });
  const disposers: Array<() => void> = [];
  installConfigBridge(makeCtx(undefined, disposers), prefs as never);
  assert.equal(prefs.listenerCount(), 0);
  assert.equal(disposers.length, 0);
});

test('config bridge disposer detaches both directions', () => {
  const prefs = makePrefs({ ...READER_CONFIG_DEFAULTS });
  const live = makeForm({ ...READER_CONFIG_DEFAULTS });
  const disposers: Array<() => void> = [];
  installConfigBridge(makeCtx({ get: () => live.form }, disposers), prefs as never);
  assert.equal(disposers.length, 1);
  for (const dispose of disposers) dispose();
  assert.equal(prefs.listenerCount(), 0);
  assert.equal(live.listenerCount(), 0);
  prefs.setStore({ motion: false });
  assert.deepEqual(live.writes, []);
});

test('plugins-page card registers the keyed seat under the plugin package name', () => {
  const seen: Array<[string, unknown]> = [];
  const slots = {
    inject(name: string, factory: () => void) {
      seen.push(['inject', name]);
      factory();
    },
    register(options: unknown) {
      seen.push(['register', options]);
      return () => {};
    },
  };
  installPluginConfigCard({ slots } as never, () => ({}) as never);
  assert.deepEqual(seen[0], ['inject', 'plugins.bundle.config']);
  assert.deepEqual(seen[1]?.[1], { name: 'plugins.bundle.config', key: 'dsh-tidy-display' });
});
