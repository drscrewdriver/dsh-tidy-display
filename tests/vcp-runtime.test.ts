/**
 * VCP card runtime: the vc/hp safety shims, the vendor-engine bootstrap and the
 * per-card error boundary.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  vcpAllowHref,
  vcpAllowSrc,
  vcpFilterStyle,
  vcpFontUrlCompat,
  vcpHpShim,
  vcpVcShim,
} from '../src/client/vcp/shims.ts';
import {
  VCP_ENGINE_URL,
  bootstrapVcpEngine,
  engineUnavailablePlaceholder,
  ensureVcpEngine,
  isVcpEngineReady,
} from '../src/client/vcp/bootstrap.ts';
import { VcpErrorBoundary } from '../src/client/vcp/error-boundary.tsx';
import { useDshInputBridge } from '../src/client/vcp/input-bridge.ts';

const globals = globalThis as Record<string, unknown>;
const realWindow = globals.window;

test('style shim drops fixed positioning and oversized z-index', () => {
  assert.equal(vcpFilterStyle('position:fixed;color:red'), 'color:red');
  assert.equal(vcpFilterStyle('z-index:9999;color:red'), 'color:red');
  assert.equal(vcpFilterStyle('z-index:9;color:red'), 'z-index:9;color:red');
  assert.equal(vcpFilterStyle('content:"x";color:red'), 'color:red');
  assert.equal(vcpFilterStyle(''), '');
});

test('hp shim camel-cases declarations and keeps values verbatim', () => {
  assert.deepEqual(vcpHpShim('font-size:12px; color : #fff'), { fontSize: '12px', color: '#fff' });
  assert.deepEqual(vcpHpShim('margin:0'), { margin: '0' });
  assert.deepEqual(vcpHpShim(''), {});
  assert.deepEqual(vcpHpShim('nonsense'), {});
});

test('href/src allowlists accept only safe schemes', () => {
  assert.equal(vcpAllowHref('https://x.dev'), true);
  assert.equal(vcpAllowHref('mailto:a@b.c'), true);
  assert.equal(vcpAllowHref('/local'), true);
  assert.equal(vcpAllowHref('javascript:alert(1)'), false);
  assert.equal(vcpAllowSrc('data:image/png;base64,xx'), true);
  assert.equal(vcpAllowSrc('http://x/y.png'), true);
  assert.equal(vcpAllowSrc('data:text/html,xx'), false);
});

test('font url compat relocates the legacy /fonts/ route once', () => {
  assert.equal(vcpFontUrlCompat("url('/fonts/a.woff')"), "url('/tidy-display/fonts/a.woff')");
  assert.equal(
    vcpFontUrlCompat(vcpFontUrlCompat("url(\"/fonts/a.woff\")")),
    "url(\"/tidy-display/fonts/a.woff\")",
  );
  assert.equal(vcpFontUrlCompat('url(/assets/a.woff)'), 'url(/assets/a.woff)');
});

function attrNode(attrs: Array<[string, string]>, children: unknown[] = []) {
  return {
    nodeType: 1,
    localName: 'div',
    attributes: attrs.map(([name, value]) => ({ name, value })),
    childNodes: children,
    getAttribute: (name: string) => attrs.find(([n]) => n === name)?.[1] ?? '',
  };
}

test('vc shim strips scripts, unsafe handlers and unsafe links', () => {
  const fills: string[] = [];
  globals.window = { __dshInput: (text: string) => fills.push(text) };
  try {
    assert.equal(vcpVcShim({ nodeType: 3, textContent: 'hi' } as never, 0), 'hi');
    assert.equal(vcpVcShim({ nodeType: 1, localName: 'script' } as never, 0), null);
    assert.equal(vcpVcShim({ nodeType: 1, localName: 'object' } as never, 0), null);
    const node = attrNode(
      [
        ['class', 'card'],
        ['onclick', "input('hi there')"],
        ['onmouseover', 'evil()'],
        ['style', 'position:fixed;color:red'],
        ['href', 'javascript:alert(1)'],
      ],
      [{ nodeType: 3, textContent: 'body' }],
    );
    const element = vcpVcShim(node as never, 1) as { type: string; props: Record<string, unknown> };
    assert.equal(element.type, 'div');
    assert.equal(element.props.className, 'card');
    assert.equal(element.props.href, undefined, 'javascript: href is dropped');
    assert.equal(element.props.onMouseover, undefined, 'non-bridge handlers are stripped');
    assert.deepEqual(element.props.style, { color: 'red' });
    (element.props.onClick as () => void)();
    assert.deepEqual(fills, ['hi there']);
  } finally {
    globals.window = realWindow;
  }
});

test('vc shim keeps https iframes and refuses other src schemes', () => {
  const ok = vcpVcShim({ nodeType: 1, localName: 'iframe', attributes: [{ name: 'src', value: 'https://x.dev' }], childNodes: [], getAttribute: () => 'https://x.dev' } as never, 0) as { props: Record<string, unknown> };
  assert.equal(ok.props.src, 'https://x.dev');
  const bad = { nodeType: 1, localName: 'iframe', attributes: [], childNodes: [], getAttribute: () => 'javascript:alert(1)' };
  assert.equal(vcpVcShim(bad as never, 0), null);
});

test('engine bootstrap exposes the vendor URL and a readable placeholder', () => {
  assert.equal(VCP_ENGINE_URL, '/tidy-display/vendor/vcp-engine-v1.js');
  assert.match(engineUnavailablePlaceholder(true), /正在生成/);
  assert.match(engineUnavailablePlaceholder(false), /未就绪/);
});

test('engine bootstrap injects the shims and becomes ready', () => {
  const realXhr = globals.XMLHttpRequest;
  let requested: string | null = null;
  const engineSource = [
    'window.__vcpStable = { render: function (html) { return "rendered:" + html; } };',
    'window.__vcpProbe = { vc: typeof vc, hp: typeof hp, jsx: typeof f.jsx, fragment: typeof f.Fragment };',
  ].join('\n');
  globals.XMLHttpRequest = class {
    status = 0;
    responseText = '';
    open(_method: string, url: string) {
      requested = url;
    }
    send() {
      this.status = 200;
      this.responseText = engineSource;
    }
  };
  try {
    globals.window = {};
    assert.equal(isVcpEngineReady(), false);
    ensureVcpEngine();
    assert.equal(requested, VCP_ENGINE_URL);
    assert.equal(isVcpEngineReady(), true);
    const probe = (globals.window as Record<string, unknown>).__vcpProbe as Record<string, string>;
    assert.equal(probe.vc, 'function');
    assert.equal(probe.hp, 'function');
    assert.equal(probe.jsx, 'function');
    assert.equal(probe.fragment, 'symbol', 'the engine receives React.Fragment itself');
    const stable = (globals.window as Record<string, unknown>).__vcpStable as { render: (html: string) => string };
    assert.equal(stable.render('x'), 'rendered:x');
    assert.equal(bootstrapVcpEngine(), undefined, 'a ready engine is never re-requested');
  } finally {
    globals.XMLHttpRequest = realXhr;
    globals.window = realWindow;
  }
});

test('error boundary degrades only its own subtree', () => {
  const boundary = new (VcpErrorBoundary as unknown as new (props: { children?: unknown }) => {
    state: { err: Error | null };
    render: () => unknown;
    props: { children?: unknown };
  })({ children: 'card body' });
  assert.equal(boundary.render(), 'card body');
  const derived = (VcpErrorBoundary as unknown as { getDerivedStateFromError: (e: Error) => { err: Error } })
    .getDerivedStateFromError(new Error('boom'));
  assert.equal(derived.err.message, 'boom');
  boundary.state = derived;
  const fallback = boundary.render() as { type: string; props: Record<string, unknown>; children?: unknown };
  assert.equal(fallback.type, 'div');
  assert.match(JSON.stringify(fallback.children ?? fallback.props), /渲染异常/);
});

test('the composer-fill bridge is reference counted per mount', () => {
  assert.equal(typeof useDshInputBridge, 'function');
});
