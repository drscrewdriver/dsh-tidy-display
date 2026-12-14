/**
 * Segment card dispatch decisions, the context-message body chooser and the
 * official-seat adapters.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SegmentCard } from '../src/client/segments/SegmentCard.tsx';
import { VcpSegmentCard } from '../src/client/segments/VcpSegmentCard.tsx';
import { OfficialActions, OfficialTail } from '../src/client/OfficialContent.tsx';
import { RailView } from '../src/client/rail/RailView.tsx';

const ROOT = join(fileURLToPath(import.meta.url), '..', '..');
const source = (path: string) => readFileSync(join(ROOT, path), 'utf8');

test('contextBody degrades every unreadable projection to the opaque body', () => {
  const body = source('src/client/native/ContextBody.tsx');
  assert.match(body, /const opaque = \{ rendered: null, summary: null, body: <OpaqueBody \{\.\.\.props\} \/> \}/);
  for (const form of ['instructions', 'catalog', 'snapshot', 'relay', 'recall']) {
    const guard = new RegExp("case '" + form + "':[\\s\\S]*?\\? opaque");
    assert.match(body, guard, form + ' without a readable source falls back to opaque');
  }
  assert.match(body, /case 'notice': \{[\s\S]*?const summary = noticeSummary\(props\.source\)/);
  assert.match(body, /noticeSummary\(props\.source\)[\s\S]*?summary === null[\s\S]*?\? opaque/);
});

test('the context form switch is an exhaustive contract', () => {
  const body = source('src/client/native/ContextBody.tsx');
  assert.match(body, /const unreachable: never = form/);
  assert.match(body, /unreachable context form/);
});

test('the context row labels what it actually rendered, not what was declared', () => {
  const row = source('src/client/native/ContextInjectionRow.tsx');
  assert.match(row, /const \{ rendered, summary, body \} = contextBody\(form, \{ content, source, t \}\)/);
  assert.match(row, /provenance \?\? producer \?\? \{ role: 'inject' as const, label: null \}/);
  assert.equal(typeof row, 'string');
});

test('segment cards keep their streaming placeholder and tone defaults', () => {
  const card = source('src/client/segments/SegmentCard.tsx');
  assert.match(card, /badgeTone = 'info'/);
  assert.match(card, /if \(streaming && children === undefined\) \{/);
  assert.match(card, /const \[sourceOpen, setSourceOpen\] = useState\(sourceInitiallyOpen === true\)/);
  assert.equal(typeof SegmentCard, 'object');
});

test('the vcp card routes scripts to the sandbox and honours the collapse default', () => {
  const card = source('src/client/segments/VcpSegmentCard.tsx');
  assert.match(card, /const collapseDefault = segmentPrefsSnapshot\(\)\.cardCollapseDefault/);
  assert.match(card, /if \(hasScriptTag\(html\)\) \{/);
  assert.match(card, /<McpAppFrame html=\{html\}/);
  assert.match(card, /import \{ isVcpEngineReady \} from '\.\.\/vcp\/bootstrap\.js'/);
  assert.equal(typeof VcpSegmentCard, 'object');
});

test('mermaid fences try the native timeline first and degrade to source', () => {
  const card = source('src/client/segments/MermaidCard.tsx');
  assert.match(card, /const timeline = parseMermaidTimeline\(source\)/);
  assert.match(card, /if \(!built\.spec\) return <MermaidSource code=\{source\} \/>/);
  assert.match(card, /type: 'mermaid', code: source/);
  assert.match(card, /data-tidy-mermaid-kind="timeline"/);
  assert.match(card, /export const MermaidCard = memo\(function MermaidCard/);
});

test('the rail takeover is reference counted and released with the rail', () => {
  const rail = source('src/client/rail/RailView.tsx');
  assert.match(rail, /const owned = enabled && hideOfficialNav/);
  assert.match(rail, /data-tidychat-hide-official-nav/);
  assert.match(rail, /takeoverOwners \+= 1/);
  assert.match(rail, /takeoverOwners -= 1/);
  assert.match(rail, /ensureRailCss\(\)/);
  assert.equal(typeof RailView, 'function');
});

test('official adapters degrade to nothing when the host seat is absent', () => {
  assert.equal(OfficialActions({ official: undefined, messageId: 'm1' } as never), null);
  assert.equal(OfficialActions({ official: {} as never, messageId: undefined } as never), null);
  const rendered: Array<[string, unknown]> = [];
  const official = {
    renderSlot: (seat: string, owner: unknown) => {
      rendered.push([seat, owner]);
      return null;
    },
  };
  const element = OfficialActions({ official: official as never, messageId: 'm1' as never }) as {
    type: string;
    props: Record<string, unknown>;
  };
  assert.equal(element.type, 'span');
  assert.equal(element.props['data-reader-official-actions'], true);
  assert.deepEqual(rendered[0]?.[1], { messageId: 'm1' });
  assert.equal(OfficialTail({ official: undefined, produced: [] } as never), null);
  assert.equal(OfficialTail({ official: official as never, owner: undefined, produced: [] } as never), null);
});
