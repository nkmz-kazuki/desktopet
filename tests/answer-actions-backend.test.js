const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { mainHarness } = require('./main-harness');

const answer = text => new Response(JSON.stringify({ status: 'completed', output: [
  { type: 'message', role: 'assistant', content: [{ type: 'output_text', text }] },
] }), { headers: { 'Content-Type': 'application/json' } });

test('regeneration branches at the selected question, commits replacement history and preserves all archive attempts', async t => {
  const bodies = [];
  let calls = 0;
  const harness = await mainHarness(t, { fetchImpl: async (_url, options) => {
    bodies.push(JSON.parse(options.body));
    return answer(['旧的第一答', '旧的第二答', '新的第一答', '后续回答'][calls++]);
  } });
  const first = await harness.invoke('chat:send', '讲讲月亮。');
  const second = await harness.invoke('chat:send', '再讲讲大海。');
  assert.equal(typeof first.turnId, 'string');
  const regenerated = await harness.invoke('chat:regenerate', first.turnId);
  assert.equal(regenerated.turnId, first.turnId);
  assert.deepEqual(Array.from(regenerated.removedTurnIds), [second.turnId]);
  assert.deepEqual(bodies[2].input, [{ role: 'user', content: '讲讲月亮。' }]);
  await assert.rejects(harness.invoke('chat:regenerate', second.turnId), /不在当前对话/);
  await harness.invoke('chat:send', '继续刚才的话题。');
  assert.deepEqual(bodies[3].input, [
    { role: 'user', content: '讲讲月亮。' }, { role: 'assistant', content: '新的第一答' },
    { role: 'user', content: '继续刚才的话题。' },
  ]);
  const archive = await fs.readFile((await harness.invoke('settings:get')).conversationFile, 'utf8');
  for (const text of ['旧的第一答', '旧的第二答', '新的第一答']) assert.ok(archive.includes(text));
});

test('an unsafe failed regeneration preserves the old answer and every later context turn', async t => {
  const bodies = [];
  let calls = 0;
  const harness = await mainHarness(t, { fetchImpl: async (_url, options) => {
    bodies.push(JSON.parse(options.body));
    return answer(['保留第一答', '保留第二答', '<ds_safety>[分类]其他</ds_safety>', '正常后续'][calls++]);
  } });
  const first = await harness.invoke('chat:send', '说一个故事。');
  await harness.invoke('chat:send', '故事继续。');
  const failed = await harness.invoke('chat:regenerate', first.turnId);
  assert.match(failed.error, /有效答案/);
  assert.equal(failed.turnId, undefined);
  await harness.invoke('chat:send', '再继续。');
  assert.deepEqual(bodies[3].input, [
    { role: 'user', content: '说一个故事。' }, { role: 'assistant', content: '保留第一答' },
    { role: 'user', content: '故事继续。' }, { role: 'assistant', content: '保留第二答' },
    { role: 'user', content: '再继续。' },
  ]);
  const archive = await fs.readFile((await harness.invoke('settings:get')).conversationFile, 'utf8');
  assert.doesNotMatch(archive, /ds_safety|\[分类\]/);
});

test('Gemini and DeepSeek regenerate through their real provider routes with isolated turn IDs', async t => {
  const calls = [];
  const harness = await mainHarness(t, { fetchImpl: async (url, options) => {
    calls.push({ url, body: JSON.parse(options.body) });
    return String(url).includes('generativelanguage')
      ? new Response(JSON.stringify({ status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: 'Gemini 回答。' }] }] }))
      : answer('DeepSeek 回答。');
  } });
  const deepseek = await harness.invoke('chat:send', '讲讲鲸鱼。');
  await harness.invoke('provider:set-active', 'gemini');
  await harness.invoke('settings:save', { apiKey: 'gemini-test-only', conversationDirectory: path.join(harness.directory, 'gemini') });
  await assert.rejects(harness.invoke('chat:regenerate', deepseek.turnId), /不在当前对话/);
  const gemini = await harness.invoke('chat:send', '讲讲星星。');
  assert.equal((await harness.invoke('chat:regenerate', gemini.turnId)).text, 'Gemini 回答。');
  assert.deepEqual(calls.at(-1).body.input, [{ type: 'user_input', content: [{ type: 'text', text: '讲讲星星。' }] }]);
  await harness.invoke('provider:set-active', 'deepseek');
  await assert.rejects(harness.invoke('chat:regenerate', gemini.turnId), /不在当前对话/);
  assert.equal((await harness.invoke('chat:regenerate', deepseek.turnId)).text, 'DeepSeek 回答。');
  await harness.invoke('chat:clear');
  await assert.rejects(harness.invoke('chat:regenerate', deepseek.turnId), /不在当前对话/);
});

test('saving a new model keeps answer actions usable and regenerates with the currently selected model', async t => {
  const bodies = [];
  const harness = await mainHarness(t, { fetchImpl: async (_url, options) => {
    bodies.push(JSON.parse(options.body)); return answer('模型回答。');
  } });
  const first = await harness.invoke('chat:send', '换一个说法。');
  await harness.invoke('settings:save', { modelId: 'deepseek-v4-pro' });
  assert.equal((await harness.invoke('chat:regenerate', first.turnId)).error, undefined);
  assert.equal(bodies.at(-1).model, 'deepseek-v4-pro');
});

test('time replies expose regeneration IDs without calling a model', async t => {
  const harness = await mainHarness(t);
  const first = await harness.invoke('chat:send', '现在几点？');
  const regenerated = await harness.invoke('chat:regenerate', first.turnId);
  assert.equal(regenerated.kind, 'time');
  assert.equal(regenerated.turnId, first.turnId);
});

test('pending answers block concurrent context writes and regeneration', async t => {
  let release;
  const harness = await mainHarness(t, { fetchImpl: () => new Promise(resolve => { release = resolve; }) });
  const pending = harness.invoke('chat:send', '慢慢想一个故事。');
  await new Promise(resolve => setImmediate(resolve));
  await assert.rejects(harness.invoke('chat:send', '不要同时发送。'), /当前回答/);
  await assert.rejects(harness.invoke('chat:regenerate', 'unknown'), /当前回答/);
  assert.throws(() => harness.invoke('chat:clear'), /当前回答/);
  assert.throws(() => harness.invoke('settings:clear-key'), /当前回答/);
  await assert.rejects(harness.invoke('settings:save', { apiKey: 'replacement-test-key' }), /当前回答/);
  assert.throws(() => harness.invoke('provider:set-active', 'gemini'), /当前回答/);
  release(answer('想好了。'));
  assert.equal((await pending).text, '想好了。');
});

test('clipboard copies exact plain text and rejects malformed or excessive payloads', async t => {
  const harness = await mainHarness(t);
  const text = '中文答案\n1. 保留格式。\nhttps://example.com/';
  assert.equal(harness.invoke('clipboard:copy-text', text), true);
  for (const payload of [null, { text }, 'x'.repeat(16 * 1024 * 1024 + 1)]) {
    assert.throws(() => harness.invoke('clipboard:copy-text', payload), /无法复制/);
  }
  assert.deepEqual(harness.clipboardWrites, [text]);
});

test('voice launcher focuses the companion, debounces simultaneous clicks and never sends chat or clipboard data', async t => {
  let release;
  const harness = await mainHarness(t, { voiceInputImpl: async handle => {
    assert.equal(handle.readBigUInt64LE(), 1n);
    return new Promise(resolve => { release = resolve; });
  } });
  const first = harness.invoke('voice:start-input');
  const second = harness.invoke('voice:start-input');
  assert.equal(harness.voiceInputHandles.length, 1);
  release();
  assert.equal(await first, true);
  assert.equal(await second, true);
  assert.equal(harness.windowState.focused, true);
  assert.ok(harness.windowCalls.some(([name]) => name === 'webContents.focus'));
  assert.deepEqual(harness.clipboardWrites, []);
  const failed = await mainHarness(t, { voiceInputImpl: async () => { throw new Error('请保持聊天窗口在前台，再点击语音输入。'); } });
  await assert.rejects(failed.invoke('voice:start-input'), /保持聊天窗口/);
});
