const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { mainHarness } = require('./main-harness');
const { GEMINI_ENDPOINT, parseGeminiAnswer, requestGemini } = require('../src/gemini-client');
const config = require('../src/model-config');

function geminiAnswer(text, extra = []) {
  return new Response(JSON.stringify({ status: 'completed', steps: [
    { type: 'thought', summary: [{ type: 'text', text: 'PRIVATE_THOUGHT' }] },
    ...extra, { type: 'model_output', content: [{ type: 'text', text }] },
  ] }), { status: 200 });
}

test('Gemini catalog uses verified current model IDs and rejects DeepSeek IDs across providers', () => {
  assert.deepEqual(config.getModelOptions('gemini').map(model => model.id), [
    'gemini-4-argon', 'gemini-3.8-flash', 'gemini-3.1-pro-preview', 'gemini-3.5-flash-lite',
  ]);
  assert.equal(config.normalizeModelId('deepseek-v4-pro', 'gemini'), 'gemini-3.8-flash');
  assert.equal(config.normalizeModelId('gemini-4-argon'), 'deepseek-flash');
});

test('first Gemini profile starts empty and requires its own key and directory', async t => {
  const harness = await mainHarness(t, { saved: { petName: '小蓝', modelId: 'deepseek-v4-pro', chatOpacity: 67 } });
  const original = await harness.invoke('settings:get');
  const gemini = await harness.invoke('provider:set-active', 'gemini');
  assert.equal(gemini.providerLabel, 'Gemini');
  assert.equal(gemini.petName, 'Gemini');
  assert.equal(gemini.modelId, 'gemini-3.8-flash');
  assert.equal(gemini.conversationDirectory, '');
  assert.equal(gemini.conversationFile, '');
  assert.equal(gemini.apiKeySet, false);
  assert.equal(gemini.configured, false);
  assert.equal((await harness.invoke('chat:send', '你好。')).requiresConfiguration, true);
  await assert.rejects(harness.invoke('settings:save', { providerId: 'deepseek' }), /角色已切换/);
  await assert.rejects(harness.invoke('settings:save', { apiKey: 'gemini-test-only' }), /对话保存目录/);
  const returned = await harness.invoke('provider:set-active', 'deepseek');
  for (const field of ['petName', 'modelId', 'chatOpacity', 'conversationDirectory', 'apiKeySet']) assert.deepEqual(returned[field], original[field]);
});

test('provider requests route to different services and histories and archives never mix', async t => {
  const calls = [];
  const harness = await mainHarness(t, { fetchImpl: async (url, options) => {
    calls.push({ url, ...options, body: JSON.parse(options.body) });
    return url === GEMINI_ENDPOINT ? geminiAnswer('Gemini 的最终回答。') : new Response(JSON.stringify({
      status: 'completed', output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'DeepSeek 的最终回答。' }] }],
    }), { status: 200 });
  } });
  const deepseek = await harness.invoke('settings:get');
  await harness.invoke('chat:send', '我的 DeepSeek 暗号是海洋。');
  await harness.invoke('provider:set-active', 'gemini');
  const directory = path.join(harness.directory, 'Gemini archive');
  const gemini = await harness.invoke('settings:save', { providerId: 'gemini', apiKey: 'gemini-test-only', modelId: 'gemini-4-argon', conversationDirectory: directory, chatOpacity: 61 });
  assert.equal(gemini.configured, true);
  const answer = await harness.invoke('chat:send', '我的 Gemini 暗号是星星。');
  assert.equal(answer.text, 'Gemini 的最终回答。');
  const request = calls.at(-1);
  assert.equal(request.url, GEMINI_ENDPOINT);
  assert.equal(request.headers['x-goog-api-key'], 'gemini-test-only');
  assert.equal(request.body.model, 'gemini-4-argon');
  assert.equal(request.body.generation_config.thinking_level, 'high');
  assert.equal(request.body.generation_config.thinking_summaries, 'none');
  assert.equal(request.body.store, false);
  assert.deepEqual(request.body.tools, [{ type: 'google_search' }]);
  assert.equal(request.signal, undefined);
  assert.equal(JSON.stringify(request.body.input).includes('海洋'), false);
  const archived = await fs.readFile(gemini.conversationFile, 'utf8');
  assert.ok(archived.includes('Gemini 的最终回答。'));
  assert.equal(archived.includes('PRIVATE_THOUGHT'), false);
  assert.equal(archived.includes('海洋'), false);
  await harness.invoke('provider:set-active', 'deepseek');
  await harness.invoke('chat:send', '请记住海洋。');
  assert.equal(calls.at(-1).headers.Authorization, 'Bearer local-test-only');
  assert.ok(JSON.stringify(calls.at(-1).body.input).includes('我的 DeepSeek 暗号是海洋。'));
  assert.equal(JSON.stringify(calls.at(-1).body.input).includes('星星'), false);
  assert.equal((await fs.readFile(deepseek.conversationFile, 'utf8')).includes('Gemini 的最终回答。'), false);
  const restored = await harness.invoke('provider:set-active', 'gemini');
  assert.equal(restored.chatOpacity, 61);
  assert.equal(restored.modelId, 'gemini-4-argon');
  await harness.invoke('chat:send', '请记住星星。');
  assert.ok(JSON.stringify(calls.at(-1).body.input).includes('我的 Gemini 暗号是星星。'));
});

test('encrypted credentials have separate files and clearing one profile never clears the other', async t => {
  const harness = await mainHarness(t, { apiKey: '', encryptionAvailable: true });
  await harness.invoke('settings:save', { apiKey: 'deepseek-fixture-key' });
  await harness.invoke('provider:set-active', 'gemini');
  await harness.invoke('settings:save', { apiKey: 'gemini-fixture-key', conversationDirectory: path.join(harness.directory, 'gemini') });
  const deepseekKey = await fs.readFile(path.join(harness.appPaths.userData, 'deepseek-key.bin'), 'utf8');
  const geminiKey = await fs.readFile(path.join(harness.appPaths.userData, 'gemini-key.bin'), 'utf8');
  assert.equal(deepseekKey, 'encrypted-fixture:deepseek-fixture-key');
  assert.equal(geminiKey, 'encrypted-fixture:gemini-fixture-key');
  const serialized = await fs.readFile(path.join(harness.appPaths.userData, 'settings.json'), 'utf8');
  assert.equal(serialized.includes('fixture-key'), false);
  await harness.invoke('settings:clear-key');
  assert.equal((await harness.invoke('settings:get')).apiKeySet, false);
  assert.equal(await fs.readFile(path.join(harness.appPaths.userData, 'deepseek-key.bin'), 'utf8'), deepseekKey);
  assert.equal((await harness.invoke('provider:set-active', 'deepseek')).apiKeySet, true);
});

test('profile selection survives restart and original settings stay available', async t => {
  const first = await mainHarness(t, { saved: { petName: '保留的名字', petForm: 'chibi', conversationDirectory: path.join(require('node:os').tmpdir(), 'desktopet-profile-original') } });
  await first.invoke('provider:set-active', 'gemini');
  await first.invoke('settings:save', { apiKey: 'gemini-test-only', conversationDirectory: path.join(first.directory, 'gemini'), modelId: 'gemini-4-argon' });
  const saved = JSON.parse(await fs.readFile(path.join(first.appPaths.userData, 'settings.json'), 'utf8'));
  const restarted = await mainHarness(t, { saved, apiKey: '' });
  assert.equal((await restarted.invoke('settings:get')).providerId, 'gemini');
  assert.equal((await restarted.invoke('settings:get')).modelId, 'gemini-4-argon');
  const original = await restarted.invoke('provider:set-active', 'deepseek');
  assert.equal(original.petName, '保留的名字');
  assert.equal(original.petForm, 'original');
  const persisted = JSON.parse(await fs.readFile(path.join(restarted.appPaths.userData, 'settings.json'), 'utf8'));
  assert.equal(persisted.providerProfiles.deepseek.petForm, 'chibi');
});

test('startup and topmost are application preferences preserved across provider changes', async t => {
  const harness = await mainHarness(t, { isPackaged: true, platform: 'win32', saved: {
    launchAtLogin: true, alwaysOnTop: false,
  } });
  const gemini = await harness.invoke('provider:set-active', 'gemini');
  assert.equal(gemini.launchAtLogin, true);
  assert.equal(gemini.alwaysOnTop, false);
  assert.equal(harness.loginUpdates, 0, 'changing a character must not disable existing Windows startup');
  await harness.invoke('settings:save', {
    providerId: 'gemini', apiKey: 'gemini-test-only', conversationDirectory: path.join(harness.directory, 'gemini'),
    launchAtLogin: false, alwaysOnTop: true,
  });
  const deepseek = await harness.invoke('provider:set-active', 'deepseek');
  assert.equal(deepseek.launchAtLogin, false);
  assert.equal(deepseek.alwaysOnTop, true);
  assert.equal(harness.loginUpdates, 1, 'only the explicit setting save changes Windows startup');
  const saved = JSON.parse(await fs.readFile(path.join(harness.appPaths.userData, 'settings.json'), 'utf8'));
  for (const profile of Object.values(saved.providerProfiles)) {
    assert.equal(profile.launchAtLogin, false);
    assert.equal(profile.alwaysOnTop, true);
  }
  const reloaded = await mainHarness(t, { saved });
  const restored = await reloaded.invoke('provider:set-active', 'gemini');
  assert.equal(restored.launchAtLogin, false);
  assert.equal(restored.alwaysOnTop, true);
});

test('an in-flight answer cannot be redirected to another provider or archive', async t => {
  let resolve;
  const pending = new Promise(done => { resolve = done; });
  const harness = await mainHarness(t, { fetchImpl: () => pending });
  const answer = harness.invoke('chat:send', '请仔细分析。');
  assert.throws(() => harness.invoke('provider:set-active', 'gemini'), /当前回答完成/);
  resolve(new Response(JSON.stringify({ status: 'completed', output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: '完成。' }] }] }), { status: 200 }));
  await answer;
  assert.equal((await harness.invoke('provider:set-active', 'gemini')).providerId, 'gemini');
});

test('Gemini extracts only model output and real search citations; missing or unsafe sources fail verification', () => {
  const data = { status: 'completed', steps: [
    { type: 'thought', summary: [{ type: 'text', text: 'PRIVATE' }] },
    { type: 'google_search_result', result: [{ title: '官方说明', url: 'https://example.org/source' }, { url: 'file:///secret' }] },
    { type: 'model_output', content: [{ type: 'text', text: '<ds_safety>PRIVATE</ds_safety>核实后的答案。' }] },
  ] };
  const text = parseGeminiAnswer(data, { needsSearch: true });
  assert.ok(text.includes('核实后的答案。'));
  assert.ok(text.includes('https://example.org/source'));
  assert.equal(text.includes('PRIVATE'), false);
  assert.equal(text.includes('file:'), false);
  assert.throws(() => parseGeminiAnswer({ status: 'in_progress', steps: data.steps }), /没有完整/);
  assert.throws(() => parseGeminiAnswer({ status: 'completed', steps: [] }, { needsSearch: true }), /没有取得可核实/);
});

test('V1 stateless continuation repeats the exact original request and joins final text and citations across hops', async () => {
  const requests = [];
  const responses = [
    { status: 'requires_continuation', continuation_token: ' opaque/checkpoint+1== ', steps: [
      { type: 'google_search_result', result: [{ title: '官方来源', url: 'https://example.org/continuation' }] },
      { type: 'model_output', content: [{ type: 'text', text: '第一段。' }] },
    ] },
    { status: 'requires_continuation', continuation_token: 'checkpoint-2', steps: [
      { type: 'thought', summary: [{ type: 'text', text: 'PRIVATE_THOUGHT' }] },
    ] },
    { status: 'requires_continuation', continuation_token: 'checkpoint-3', steps: [] },
    { status: 'completed', model: 'gemini-4-argon', steps: [{ type: 'model_output', content: [{ type: 'text', text: '第二段。' }] }] },
  ];
  const result = await requestGemini({
    apiKey: 'gemini-test-only', modelId: 'gemini-4-argon', instructions: '只输出最终答案。',
    history: [{ role: 'user', content: '之前的问题。' }, { role: 'assistant', content: '之前的答案。' }],
    message: '请查询最新资料。', needsSearch: true,
    fetchImpl: async (url, options) => {
      assert.equal(url, 'https://generativelanguage.googleapis.com/v1/interactions');
      assert.equal(options.signal, undefined);
      requests.push(JSON.parse(options.body));
      return new Response(JSON.stringify(responses.shift()), { status: 200 });
    },
  });
  assert.equal(requests.length, 4);
  assert.equal(requests[0].store, false);
  assert.equal(requests[1].continuation_token, ' opaque/checkpoint+1== ', 'opaque token must be returned unchanged');
  assert.equal(requests[2].continuation_token, 'checkpoint-2');
  assert.equal(requests[3].continuation_token, 'checkpoint-3');
  for (const request of requests.slice(1)) {
    const { continuation_token, ...original } = request;
    assert.deepEqual(original, requests[0]);
    assert.equal('previous_interaction_id' in request, false, 'stateless continuation must resend input');
  }
  assert.ok(result.text.startsWith('第一段。第二段。'));
  assert.ok(result.text.includes('https://example.org/continuation'));
  assert.equal(result.text.includes('PRIVATE_THOUGHT'), false);
});

test('failed or malformed continuation never returns partial output or opaque tokens', async t => {
  for (const mode of ['missing', 'duplicate', 'http-failure', 'failed-status']) {
    await t.test(mode, async () => {
      let count = 0;
      const response = () => ({ status: 'requires_continuation', continuation_token: 'PRIVATE_CHECKPOINT_TOKEN',
        steps: [{ type: 'model_output', content: [{ type: 'text', text: 'PARTIAL_OUTPUT' }] }] });
      await assert.rejects(requestGemini({
        apiKey: 'gemini-test-only', modelId: 'gemini-4-argon', instructions: '', history: [], message: '继续分析。',
        fetchImpl: async () => {
          count += 1;
          const data = response();
          if (mode === 'missing') delete data.continuation_token;
          if (count === 2 && mode === 'http-failure') return new Response(JSON.stringify({ secret: 'PRIVATE_CHECKPOINT_TOKEN' }), { status: 503 });
          if (count === 2 && mode === 'failed-status') data.status = 'failed';
          return new Response(JSON.stringify(data), { status: 200 });
        },
      }), error => {
        assert.equal(error.message.includes('PRIVATE_CHECKPOINT_TOKEN'), false);
        assert.equal(error.message.includes('PARTIAL_OUTPUT'), false);
        return true;
      });
      assert.equal(count, mode === 'missing' ? 1 : 2);
    });
  }
});
