/**
 * Tool summary row derivation (src/client/native/tool-call-model.ts): variant
 * classification, one-line summaries, expanded bodies and error flattening.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  VARIANT_TITLES,
  classifyTool,
  relativizeToCwd,
  resultText,
  toolRowModel,
} from '../src/client/native/tool-call-model.ts';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(fileURLToPath(import.meta.url), '..', '..');

test('tool names classify onto the row variants the generic renderer owns', () => {
  assert.equal(classifyTool('bash'), 'bash');
  assert.equal(classifyTool('pwsh'), 'bash');
  assert.equal(classifyTool('web_fetch'), 'read');
  assert.equal(classifyTool('cordis_package_inspect'), 'read');
  assert.equal(classifyTool('web_search'), 'search');
  assert.equal(classifyTool('grep'), 'search');
  assert.equal(classifyTool('run_code'), 'code');
  assert.equal(classifyTool('write'), 'write');
  assert.equal(classifyTool('edit'), 'edit');
  assert.equal(classifyTool('cordis_run'), 'others');
  assert.equal(classifyTool('cordis_define'), 'others');
  assert.equal(classifyTool('anything_else'), 'others');
  assert.equal(VARIANT_TITLES.others, 'Tool call');
});

test('a running call derives summary, body and null result output', () => {
  const running = { callId: 'c1', argsRaw: JSON.stringify({ description: 'list files', command: 'ls' }) };
  const model = toolRowModel('bash', running as never);
  assert.equal(model.variant, 'bash');
  assert.equal(model.title, 'Bash');
  assert.equal(model.state, 'running');
  assert.equal(model.summary, 'list files');
  assert.equal(model.output, null);
  assert.equal(model.errorSummary, null);
  assert.deepEqual(JSON.parse(model.body!), { description: 'list files', command: 'ls' });
});

test('file rows expose the openable path while the summary shortens it to the cwd', () => {
  const running = { callId: 'c2', argsRaw: JSON.stringify({ path: 'E:/work/src/a.ts', limit: 5 }) };
  const model = toolRowModel('read', running as never, 'E:/work');
  assert.equal(model.summary, 'src/a.ts');
  assert.equal(model.filePath, 'E:/work/src/a.ts');
  assert.equal(classifyTool('web_fetch'), 'read');
  const url = toolRowModel('web_fetch', { callId: 'c3', argsRaw: JSON.stringify({ url: 'https://x.dev/doc' }) } as never);
  assert.equal(url.filePath, undefined, 'a URL read is not an openable file path');
});

test('unclassified rows keep the tool name in the summary slot', () => {
  const model = toolRowModel('mystery_tool', { callId: 'c9', argsRaw: '' } as never);
  assert.equal(model.title, 'Tool call');
  assert.equal(model.summary, 'mystery_tool · c9');
  assert.equal(model.filePath, undefined);
});

test('the code row shows the program itself as its expanded body', () => {
  const model = toolRowModel('run_code', {
    callId: 'c4',
    argsRaw: JSON.stringify({ description: 'probe', code: 'print(1)' }),
  } as never);
  assert.equal(model.body, 'print(1)');
  assert.equal(model.summary, 'probe');
});

test('non-JSON arguments fall back to the raw slice instead of throwing', () => {
  const model = toolRowModel('read', { callId: 'c5', argsRaw: '{"path": "E:/wo' } as never);
  assert.equal(model.body, '{"path": "E:/wo');
  assert.equal(model.summary, '{"path": "E:/wo');
});

test('settled results flatten to text and errors surface the first line', () => {
  const ok = {
    kind: 'tool-result',
    callId: 'c1',
    call: { argsRaw: JSON.stringify({ command: 'ls' }) },
    content: [{ type: 'text', text: 'line1\nline2' }],
    isError: false,
    subCalls: [],
  };
  const model = toolRowModel('bash', ok as never);
  assert.equal(model.state, 'ok');
  assert.equal(model.output, 'line1\nline2');
  assert.equal(model.errorSummary, null);

  const failed = { ...ok, isError: true, content: [{ type: 'text', text: 'boom\nstack' }] };
  const errorModel = toolRowModel('bash', failed as never);
  assert.equal(errorModel.state, 'error');
  assert.equal(errorModel.errorSummary, 'boom');

  const stopped = { ...ok, error: { code: 'interrupted', name: 'Interrupted' } };
  assert.equal(toolRowModel('bash', stopped as never).state, 'stopped');
});

test('resultText uses the structured error when the content is empty', () => {
  const node = { kind: 'tool-result', callId: 'c1', content: [], error: { name: 'E', code: 'E1' } };
  assert.equal(resultText(node as never), 'E: E1');
  const shaped = { kind: 'tool-result', callId: 'c1', content: [{ type: 'image', attachmentId: 'a' }] };
  assert.equal(resultText(shaped as never), JSON.stringify({ type: 'image', attachmentId: 'a' }, null, 2));
});

test('relativizeToCwd strips only a true workspace root prefix', () => {
  assert.equal(relativizeToCwd('E:/w/a.ts', 'E:/w/'), 'a.ts');
  assert.equal(relativizeToCwd('E:\\w\\a.ts', 'E:\\w'), 'a.ts');
  assert.equal(relativizeToCwd('E:/other/a.ts', 'E:/w'), 'E:/other/a.ts');
  assert.equal(relativizeToCwd('E:/w/a.ts', undefined), 'E:/w/a.ts');
  assert.equal(relativizeToCwd('E:/w/a.ts', ''), 'E:/w/a.ts');
});

test('reference glyphs switch by domain and honour the size prop', () => {
  const source = readFileSync(join(ROOT, 'src', 'client', 'native', 'ReferenceIcon.tsx'), 'utf8');
  assert.match(source, /export type ReferenceIconKind = 'session' \| 'file' \| 'folder'/);
  assert.match(source, /export function ReferenceIcon\(\{ kind, size = 16, className \}/);
  assert.match(source, /case 'session':[\s\S]*?case 'file': return <IconBrowseOutlineRegular size=\{size\}/);
  assert.match(source, /case 'folder': return <IconFolderCloseRegular size=\{size\}/);
});
