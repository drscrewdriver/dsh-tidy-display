/**
 * Block rendering, fold presentation, lanes and status chrome.
 *
 * Component modules that own React hooks cannot be invoked outside a renderer,
 * so the assertions split: the pure derivation is exercised directly, and the
 * render decisions that only exist inside a component are pinned against the
 * module source that implements them.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FoldSummaryText, SubtleNumberRoll } from '../src/client/LiveFold.tsx';
import { ReasoningCard } from '../src/client/ReasoningCard.tsx';
import { TurnMetrics } from '../src/client/TurnMetrics.tsx';
import { WAIT_OVERTIME_MS, WaitClock } from '../src/client/WaitClock.tsx';
import { WaitingStatus } from '../src/client/WaitingStatus.tsx';

const ROOT = join(fileURLToPath(import.meta.url), '..', '..');
const source = (path: string) => readFileSync(join(ROOT, path), 'utf8');

test('user-message content maps onto the assistant block vocabulary', () => {
  const text = source('src/client/Blocks.tsx');
  assert.match(text, /export function contentBlocks\(content: UserMessageNode\['content'\]\): AssistantBlock\[\] \{/);
  assert.match(text, /if \(block\.type === 'text'\) return \{ kind: 'text', text: block\.text \}/);
  assert.match(text, /if \(block\.type === 'image'\) return \{ kind: 'image', attachment: block\.attachment \}/);
  assert.match(text, /return \{ kind: 'other', block \}/);
});

test('assistant blocks render through the documented seat and stay keyed', () => {
  const text = source('src/client/Blocks.tsx');
  assert.match(text, /renderSlotChain\('dsh-tidy-display\.block'/);
  assert.match(text, /block\.kind === 'image' \?/);
  assert.match(text, /export function CopyAnswer/);
  assert.match(text, /export function UserMessageActions/);
});

test('fold summary splits prose from numbers and the closed summary keeps the count', () => {
  const liveFold = source('src/client/LiveFold.tsx');
  assert.match(liveFold, /const regex = \/\(\[\^\\d\]\+\)\(\\d\+\)\/g/);
  assert.match(liveFold, /data-reader-fold-summary=\{summary\}/);
  const closed = source('src/client/ClosedProcessSummary.tsx');
  assert.match(closed, /if \(!steps\.length\) return null/);
  assert.match(closed, /const summary = foldSummary\(steps\)/);
  assert.match(closed, /<DiffStat steps=\{steps\} label=\{summary\} \/>/);
  assert.equal(typeof FoldSummaryText, 'function');
  assert.equal(typeof SubtleNumberRoll, 'function');
});

test('the diff stat and turn metrics expose their computed figures', () => {
  const diff = source('src/client/DiffPanel.tsx');
  assert.match(diff, /export function DiffStat/);
  const metrics = source('src/client/TurnMetrics.tsx');
  assert.match(metrics, /tokensPerSecond/);
  assert.match(metrics, /ttftMs/);
  assert.match(metrics, /runMs/);
  assert.equal(typeof TurnMetrics, 'object');
});

test('the choreographed flow refuses to run without its snapshot provider', () => {
  const flow = source('src/client/ChoreographedFlow.tsx');
  assert.match(flow, /throw new Error\('Flow snapshot provider missing'\)/);
  assert.match(flow, /const bypass = !motion \|\| !enabled \|\| urgent \|\| !visible/);
  assert.match(flow, /export const useFlowChat: ReaderProps\['useChat'\] = selector => \{/);
});

test('the reasoning card pauses its follow behaviour with the stream', () => {
  const reasoning = source('src/client/ReasoningCard.tsx');
  assert.match(reasoning, /const \{ paused = false \} = useContext\(StreamMotionContext\)/);
  assert.match(reasoning, /pinBottom/);
  assert.equal(typeof ReasoningCard, 'function');
});

test('tool activity keeps a preview snapshot while a row is collapsed', () => {
  const activity = source('src/client/ToolActivity.tsx');
  assert.match(activity, /const heldPreview = useRef\(\{ entry, model, phase \}\)/);
  assert.match(activity, /if \(!selected\) heldPreview\.current = \{ entry, model, phase \}/);
  assert.match(activity, /activitySummary\(entry\)/);
  assert.match(activity, /export const ToolActivity = memo\(function ToolActivityView\(/);
});

test('nested tool media stops at the depth cap', () => {
  const activity = source('src/client/ToolActivity.tsx');
  assert.match(activity, /export function ToolMedia\(\{ block, depth = 0, \.\.\.render \}/);
  assert.match(activity, /if \(depth > 6\) return <p className=\{css\.meta\}>更深的嵌套调用可在原对话查看。<\/p>/);
  assert.ok(activity.includes('block.subCalls.map(child => <ToolMedia key={child.callId} {...render} block={child} depth={depth + 1} />)'), 'nested calls recurse one depth deeper');
});

test('the wait clock starts counting past the overtime threshold', () => {
  assert.equal(WAIT_OVERTIME_MS, 10_000);
  const clock = source('src/client/WaitClock.tsx');
  assert.match(clock, /const overtime = waited >= WAIT_OVERTIME_MS/);
  assert.match(clock, /data-reader-wait-badge/);
  assert.match(clock, /const anchor = startTime \?\? mountedAt/);
  assert.equal(typeof WaitClock, 'function');
});

test('the waiting status shares one clock readout with the group status', () => {
  const element = WaitingStatus({ anchor: { key: 'k1', time: null }, label: '等待模型' } as never) as {
    type: string;
    props: Record<string, unknown>;
  };
  assert.equal(element.type, 'div');
  assert.equal(element.props.role, 'status');
  assert.equal(element.props['aria-live'], 'polite');
  assert.equal(element.props['data-reader-turn-status'], true);
  assert.equal(element.props['data-reader-wait-start'], '');
  const clock = (element.props.children as Array<{ type: unknown; props: Record<string, unknown> }>)[1]!;
  assert.equal(clock.type, WaitClock);
  assert.equal(clock.props.startTime, null);
});

test('sticky lanes publish their real geometry under the documented variables', () => {
  const laneSource = source('src/client/StickyLane.tsx');
  assert.match(laneSource, /data-reader-lane=\{kind\}/);
  assert.match(laneSource, /data-ud-check=\{kind === 'toolbar' \? 'reader-toolbar' : undefined\}/);
  assert.match(laneSource, /--reader-toolbar-height/);
  assert.match(laneSource, /--reader-status-height/);
  assert.match(laneSource, /--reader-control-width/);
  assert.match(laneSource, /new ResizeObserver\(update\)/);
});

test('word motion rides the document timeline and one word scope per tree', () => {
  const motion = source('src/client/word-motion.tsx');
  assert.match(motion, /document\.timeline\.currentTime/);
  assert.match(motion, /new WordTimeline\(\)/);
  assert.match(motion, /WordScope\.Provider value=\{scope\}/);
  assert.match(motion, /export function MotionPlainText\b/);
  assert.match(motion, /export function MotionMarkdown\b/);
});
