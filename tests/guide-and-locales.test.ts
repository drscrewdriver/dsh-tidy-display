/**
 * First-run guide copy/state and the plugin's conversation-surface dictionaries.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  GUIDE_LOCALES,
  currentGuideLocale,
  guideLabels,
  guideLang,
  guideSteps,
  isGuideSkipped,
  normalizeGuideLocale,
  resetGuide,
  skipGuide,
} from '../src/client/guide.tsx';
import { TIDY_DISPLAY_GUIDE_STEPS } from '../src/client/guide-steps.ts';
import {
  NS,
  dictionaries,
  en,
  installTranslate,
  t,
  zh,
} from '../src/client/locales.ts';

const globals = globalThis as Record<string, unknown>;
const realDocument = globals.document;
const realStorage = globals.localStorage;

function withDocumentLang(lang: string) {
  globals.document = { documentElement: { lang } };
}

function withStorage() {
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
  return map;
}

test('guide locales normalise the primary subtag and reject unknown tags', () => {
  assert.deepEqual([...GUIDE_LOCALES], ['zh', 'en', 'ja', 'ko', 'fr', 'de', 'it', 'ru', 'es', 'pt']);
  assert.equal(normalizeGuideLocale('zh-CN'), 'zh');
  assert.equal(normalizeGuideLocale('PT_br'), 'pt');
  assert.equal(normalizeGuideLocale(' JA '), 'ja');
  assert.equal(normalizeGuideLocale('xx-YY'), null);
  assert.equal(normalizeGuideLocale(''), null);
});

test('the guide follows the host document language and falls back to English', () => {
  try {
    withDocumentLang('ru-RU');
    assert.equal(currentGuideLocale(), 'ru');
    assert.equal(guideLang(), 'ru');
    withDocumentLang('kl');
    assert.equal(currentGuideLocale(), 'en');
  } finally {
    globals.document = realDocument;
  }
});

test('guide labels and steps walk the locale fallback chain', () => {
  try {
    withDocumentLang('ja');
    const labels = guideLabels();
    assert.equal(typeof labels.restart, 'string');
    assert.match(labels.stepOf(2, 3), /2/);
    const steps = guideSteps({ zh: TIDY_DISPLAY_GUIDE_STEPS.zh, en: TIDY_DISPLAY_GUIDE_STEPS.en });
    assert.equal(steps.length, 3);
    assert.equal(steps[0]!.title, TIDY_DISPLAY_GUIDE_STEPS.en![0]!.title, 'unknown locale falls back to en');
    assert.deepEqual(guideSteps(undefined), []);
    assert.equal(guideSteps({ pt: [] }).length, 0);
  } finally {
    globals.document = realDocument;
  }
});

test('guide steps ship zh and en copy with distinct non-empty titles', () => {
  for (const locale of ['zh', 'en'] as const) {
    const steps = TIDY_DISPLAY_GUIDE_STEPS[locale]!;
    assert.equal(steps.length, 3);
    for (const step of steps) {
      assert.ok(step.title.length > 0 && step.body.length > 0);
    }
    assert.equal(new Set(steps.map(step => step.title)).size, 3);
  }
});

test('skip/reset the guide through storage', () => {
  const map = withStorage();
  try {
    assert.equal(isGuideSkipped('tidy-display'), false);
    skipGuide('tidy-display');
    assert.equal(isGuideSkipped('tidy-display'), true);
    assert.equal(map.get('dsh.guide.tidy-display.skipped'), '1');
    resetGuide('tidy-display');
    assert.equal(isGuideSkipped('tidy-display'), false);
  } finally {
    globals.localStorage = realStorage;
  }
  assert.equal(isGuideSkipped('tidy-display'), false, 'missing storage reads as not skipped');
});

test('every dictionary keeps the zh key set and no empty copy', () => {
  const keys = Object.keys(zh).sort();
  assert.equal(NS, 'dsh-tidy-display');
  for (const [locale, dictionary] of Object.entries(dictionaries)) {
    assert.deepEqual(Object.keys(dictionary).sort(), keys, locale + ' key set drifted');
    for (const key of keys) {
      assert.ok(dictionary[key]!.length > 0, locale + ' ' + key + ' is empty');
    }
  }
  assert.equal(dictionaries.en, en);
  assert.deepEqual(Object.keys(en).sort(), keys);
});

test('t() prefers the bound translator then zh, interpolating params', () => {
  try {
    installTranslate(null);
    assert.equal(t('common.copy'), '复制');
    assert.equal(t('common.expandLines', { n: 3 }), '展开其余 3 行');
    assert.equal(t('missing.key'), 'missing.key');
    installTranslate(key => (key === 'common.copy' ? 'COPY' : key));
    assert.equal(t('common.copy'), 'COPY');
    assert.equal(t('common.copied'), '已复制', 'the bound translator only wins when it resolves');
    installTranslate(() => {
      throw new Error('locale service down');
    });
    assert.equal(t('common.copy'), '复制');
  } finally {
    installTranslate(null);
  }
});
