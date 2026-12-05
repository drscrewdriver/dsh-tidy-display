/**
 * Mermaid `timeline` takeover tests.
 *
 * Contract under test: `parseMermaidTimeline` is the ONLY gate deciding
 * whether a timeline fence is re-rendered as a native GenUI timeline node or
 * handed back to the engine. Its rule is deliberately two-sided:
 *
 * - a source it understands must come back COMPLETE — every event on the rail,
 *   the period tick attached exactly once per line, the `title` preserved;
 * - a source using anything outside that vocabulary must return `undefined`,
 *   because the caller then takes the unchanged engine path. Silently
 *   half-rendering is the one outcome worse than the bug being fixed.
 *
 * The first fixture is the live regression sample (session-3be579c6,
 * 2026-12-05): the fence that reported "图表渲染失败，已显示源码".
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseMermaidTimeline } from '../src/client/segments/mermaid-timeline.js';

/** Verbatim fence body from the reported failure. */
const LIVE = [
  'timeline',
  '    title office skill 形态演进（按首次进 tag 记）',
  '    2026-09-17 · 0.1.6-alpha.2 : 三格式 skill 首次进仓',
  '    2026-09-23 · 0.1.7-rc.1   : Kit CLI 随发行版走',
  '    2026-10-14 · 0.2.1-alpha.3 : 七入口渐进式目录（router + 3 格式 + 3 操作）',
  '    2026-10-12                 : 结构校验器 check_office.py 移除',
  '    2026-11-11 · 0.2.2-rc.2   : 操作技能改原生工具，目录回到四入口',
  '    2026-11-22 · 0.2.3-alpha.1 : 四入口收成单 office',
  '    2026-11-28 · 0.2.3-alpha.3 : 工具改名 document_*（skill 正文随之改词）',
].join('\n');

test('真实事故样本:标题 + 7 条事件全部落到轨道上', () => {
  const parsed = parseMermaidTimeline(LIVE);
  assert.ok(parsed !== undefined, 'live sample must parse');
  assert.equal(parsed.title, 'office skill 形态演进（按首次进 tag 记）');
  assert.equal(parsed.items.length, 7);
  // 首条:period 作为刻度,事件作为标题
  assert.deepEqual(parsed.items[0], { title: '三格式 skill 首次进仓', time: '2026-09-17 · 0.1.6-alpha.2' });
  // 无版本的那条只留下日期刻度
  assert.deepEqual(parsed.items[3], { title: '结构校验器 check_office.py 移除', time: '2026-10-12' });
  // 末条不丢
  assert.equal(parsed.items[6].title, '工具改名 document_*（skill 正文随之改词）');
  // 事件文本不得带刻度前缀(否则右侧刻度会重复出现在标题里)
  for (const item of parsed.items) {
    assert.ok(!item.title.includes('2026-'), item.title);
  }
});

test('多事件行:首事件持有刻度,其余是同刻事件不重复刻度', () => {
  const parsed = parseMermaidTimeline('timeline\n  2004 : Facebook : Google');
  assert.ok(parsed !== undefined);
  assert.deepEqual(parsed.items, [{ title: 'Facebook', time: '2004' }, { title: 'Google' }]);
});

test('无 title 的源码不虚构标题', () => {
  const parsed = parseMermaidTimeline('timeline\n  2002 : LinkedIn');
  assert.ok(parsed !== undefined);
  assert.equal(parsed.title, undefined);
  assert.deepEqual(parsed.items, [{ title: 'LinkedIn', time: '2002' }]);
});

test('只有刻度没有事件的行照样保留为条目', () => {
  const parsed = parseMermaidTimeline('timeline\n  2002');
  assert.ok(parsed !== undefined);
  assert.deepEqual(parsed.items, [{ title: '2002' }]);
});

test('注释行丢弃,前后 frontmatter/init 剥掉', () => {
  const withPreamble = '---\ntitle: 图\n---\n%%{init: {"theme":"dark"}}%%\ntimeline\n  %% 备注\n  2002 : LinkedIn';
  const parsed = parseMermaidTimeline(withPreamble);
  assert.ok(parsed !== undefined, 'preamble is theme-only and must not block the takeover');
  assert.deepEqual(parsed.items, [{ title: 'LinkedIn', time: '2002' }]);
});

test('CRLF 源与 LF 等价', () => {
  const parsed = parseMermaidTimeline('timeline\r\n  2002 : LinkedIn\r\n  2004 : Facebook');
  assert.ok(parsed !== undefined);
  assert.equal(parsed.items.length, 2);
  assert.deepEqual(parsed.items[0], { title: 'LinkedIn', time: '2002' });
});

test('无损子集之外一律拒绝(交回引擎路径)', () => {
  // section 分组：原生节点没有等价的组头，伪造成里程碑就是造假
  assert.equal(parseMermaidTimeline('timeline\n  section 早期\n  2002 : LinkedIn'), undefined);
  // 事件类样式：无法复现
  assert.equal(parseMermaidTimeline('timeline\n  2002 : LinkedIn :::critical'), undefined);
  // 非 timeline 头
  assert.equal(parseMermaidTimeline('graph LR\n  A --> B'), undefined);
  // 头行带参数：不是我们理解的语法
  assert.equal(parseMermaidTimeline('timeline TD\n  2002 : LinkedIn'), undefined);
  // 未闭合 frontmatter
  assert.equal(parseMermaidTimeline('---\ntitle: 图\ntimeline\n  2002 : LinkedIn'), undefined);
  // 重复 title(多段标题特性)
  assert.equal(parseMermaidTimeline('timeline\n  title A\n  title B\n  2002 : X'), undefined);
});

test('空/无条目源码不接管', () => {
  assert.equal(parseMermaidTimeline(''), undefined);
  assert.equal(parseMermaidTimeline('timeline'), undefined);
  assert.equal(parseMermaidTimeline('timeline\n   \n'), undefined);
  assert.equal(parseMermaidTimeline('timeline\n  title 只有标题'), undefined);
});

test('普通代码/JSON 不误判为 timeline', () => {
  assert.equal(parseMermaidTimeline('{"items":[]}'), undefined);
  assert.equal(parseMermaidTimeline('const timeline = build()'), undefined);
  // 整体缩进容忍(与前端 stripPreamble 的 trim 同口径),但行内出现不算图头
  assert.ok(parseMermaidTimeline('  timeline\n  2002 : X') !== undefined);
  assert.equal(parseMermaidTimeline('log timeline\n  2002 : X'), undefined);
});
