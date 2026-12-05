const test = require('node:test');
const assert = require('node:assert/strict');
const { rendererHarness, deferred } = require('./renderer-harness');

const findChild = (root, className) => root.children.find(child => child.classList.contains(className));
const answers = harness => harness.get('messages').children.filter(row => row.classList.contains('has-actions'));
const controls = row => {
  const toolbar = findChild(row, 'message-actions');
  return { regenerate: findChild(toolbar, 'answer-regenerate'), copy: findChild(toolbar, 'answer-copy') };
};
function loadImages(harness) {
  for (const id of ['petImage', 'petHappyImage', 'petChibiImage', 'petChibiHappyImage', 'geminiImage', 'geminiHappyImage', 'geminiChibiImage', 'geminiChibiHappyImage']) {
    Object.assign(harness.get(id), { complete: true, naturalWidth: 1024, naturalHeight: 1536 });
  }
}

test('actual answers get two small accessible actions while greetings and raw model text stay inert', async () => {
  const text = '<img src=x onerror="private()">\n1. 原样复制，保留换行与 **符号**。';
  const harness = await rendererHarness({ sendChat: async () => ({ text, kind: 'model', turnId: 'safe-answer' }) });
  assert.equal(answers(harness).length, 0);
  await harness.send('请保留这段原文。');
  const [row] = answers(harness);
  assert.equal(row.dataset.turnId, 'safe-answer');
  assert.equal(row.children[0].textContent, text);
  assert.equal(row.children[0].children.length, 0, 'answer is plain text, not parsed HTML');
  const { regenerate, copy } = controls(row);
  assert.equal(regenerate.getAttribute('aria-label'), '重新生成');
  assert.equal(copy.getAttribute('aria-label'), '复制');
  await copy.dispatch('click');
  assert.deepEqual(harness.calls.copyText, [text]);
  assert.equal(copy.getAttribute('aria-label'), '已复制');
  assert.equal(copy.classList.contains('copied'), true);
  await harness.advance(1600);
  assert.equal(copy.getAttribute('aria-label'), '复制');
  assert.equal(copy.classList.contains('copied'), false);
  assert.equal(harness.calls.sendChat.length, 1);
});

test('regenerating an earlier answer keeps it readable until success and starts the continued conversation there', async () => {
  const pending = deferred();
  const harness = await rendererHarness({ regenerateChat: () => pending.promise });
  await harness.send('第一问');
  const [original] = answers(harness);
  await harness.send('第二问');
  const later = answers(harness)[1];
  const previousRows = [...harness.get('messages').children];
  harness.get('chatInput').value = '尚未发送的草稿';
  const { regenerate, copy } = controls(original);
  const request = regenerate.dispatch('click');
  await harness.flush();
  assert.equal(original.children[0].textContent, '已回答。');
  assert.equal(later.removed, undefined);
  assert.equal(harness.get('sendBtn').disabled, true);
  assert.equal(harness.get('switchProviderBtn').disabled, true);
  assert.equal(harness.get('clearChatBtn').disabled, true);
  assert.equal(controls(later).regenerate.disabled, true);
  assert.equal(copy.disabled, false);
  await harness.get('clearChatBtn').dispatch('click');
  assert.deepEqual(harness.calls.clearChat, []);
  await copy.dispatch('click');
  assert.deepEqual(harness.calls.copyText, ['已回答。']);
  pending.resolve({ text: '改写后的第一答。', kind: 'model', turnId: original.dataset.turnId, removedTurnIds: [later.dataset.turnId] });
  await request;
  assert.equal(original.children[0].textContent, '改写后的第一答。');
  assert.equal(later.removed, true);
  const priorIndex = previousRows.indexOf(original);
  assert.deepEqual(harness.get('messages').children, previousRows.slice(0, priorIndex + 1));
  assert.equal(harness.get('chatInput').value, '尚未发送的草稿');
  assert.equal(harness.get('sendBtn').disabled, false);
  assert.equal(regenerate.disabled, false);
  assert.equal(controls(original).copy.getAttribute('aria-label'), '复制');
  await copy.dispatch('click');
  assert.equal(harness.calls.copyText.at(-1), '改写后的第一答。');
  assert.deepEqual(harness.calls.regenerateChat, [original.dataset.turnId]);
  assert.equal(harness.calls.sendChat.length, 2, 'regeneration uses its own backend operation');
});

test('regeneration errors leave the old answer and all later rows intact and allow retrying the same turn', async () => {
  for (const failure of ['result', 'throw']) {
    let failed = true;
    const harness = await rendererHarness({ regenerateChat: async turnId => {
      if (failed) {
        if (failure === 'throw') throw new Error('连接暂时中断，请重试。');
        return { error: '连接暂时中断，请重试。' };
      }
      return { text: '重试成功。', kind: 'model', turnId, removedTurnIds: [] };
    } });
    await harness.send('第一问');
    await harness.send('后续提问');
    const [row, later] = answers(harness);
    const snapshot = [...harness.get('messages').children];
    await controls(row).regenerate.dispatch('click');
    assert.deepEqual(harness.get('messages').children, snapshot);
    assert.equal(row.children[0].textContent, '已回答。');
    assert.equal(later.removed, undefined);
    assert.match(findChild(row, 'answer-feedback').textContent, /连接暂时中断/);
    assert.equal(findChild(row, 'answer-feedback').getAttribute('role'), 'status');
    assert.equal(controls(row).regenerate.disabled, false);
    failed = false;
    await controls(row).regenerate.dispatch('click');
    assert.equal(row.children[0].textContent, '重试成功。');
    assert.equal(findChild(row, 'answer-feedback'), undefined);
    assert.deepEqual(harness.calls.regenerateChat, [row.dataset.turnId, row.dataset.turnId]);
  }
});

test('clipboard errors are visible beside the answer without changing its content or locking copy', async () => {
  const harness = await rendererHarness({ copyError: '暂时无法复制，请重试。' });
  await harness.send('一个问题');
  const [row] = answers(harness);
  await controls(row).copy.dispatch('click');
  assert.equal(row.children[0].textContent, '已回答。');
  assert.match(findChild(row, 'answer-feedback').textContent, /无法复制/);
  assert.equal(controls(row).copy.disabled, false);
  assert.equal(controls(row).copy.getAttribute('aria-label'), '复制');
});

test('both providers launch voice typing only on a click, focus the draft, and never submit it automatically', async () => {
  for (const providerId of ['deepseek', 'gemini']) {
    const harness = await rendererHarness({ settings: { providerId, configured: true } });
    assert.deepEqual(harness.calls.startVoiceInput, []);
    harness.get('chatInput').value = '保留已输入文字';
    harness.get('sendBtn').focus();
    await harness.get('voiceBtn').dispatch('click');
    assert.deepEqual(harness.calls.startVoiceInput, ['chatInput']);
    assert.equal(harness.get('chatInput').value, '保留已输入文字');
    assert.deepEqual(harness.calls.sendChat, []);
    assert.equal(harness.get('voiceBtn').disabled, false);
  }
});

test('voice startup is guarded against duplicate clicks and failures preserve the input with a useful message', async () => {
  const pending = deferred();
  const harness = await rendererHarness({ startVoiceInput: () => pending.promise });
  loadImages(harness);
  harness.get('chatInput').value = '草稿还在';
  const startup = harness.get('voiceBtn').dispatch('click');
  await harness.flush();
  assert.equal(harness.get('voiceBtn').disabled, true);
  assert.equal(harness.get('switchProviderBtn').disabled, true);
  await harness.get('voiceBtn').dispatch('click');
  await harness.get('switchProviderBtn').dispatch('click');
  assert.deepEqual(harness.calls.startVoiceInput, ['chatInput']);
  assert.deepEqual(harness.calls.setActiveProvider, []);
  pending.reject(new Error('请检查麦克风和 Windows 语音设置。'));
  await startup;
  assert.equal(harness.get('voiceBtn').disabled, false);
  assert.equal(harness.get('switchProviderBtn').disabled, false);
  assert.equal(harness.get('chatInput').value, '草稿还在');
  assert.deepEqual(harness.calls.sendChat, []);
  assert.match(harness.get('messages').children.at(-1).children[0].textContent, /麦克风.*Windows/);
});

test('provider switches keep each answer action attached to its own original conversation', async () => {
  const harness = await rendererHarness({ profiles: { gemini: { configured: true, apiKeySet: true, conversationDirectory: 'D:\\Gemini' } },
    sendChat: async question => ({ text: question + '的回答', kind: 'model', turnId: question }) });
  loadImages(harness);
  await harness.send('DeepSeek问题');
  const [deepseek] = answers(harness);
  await harness.get('switchProviderBtn').dispatch('click');
  assert.equal(answers(harness).length, 0);
  await harness.send('Gemini问题');
  const [gemini] = answers(harness);
  await controls(gemini).copy.dispatch('click');
  assert.equal(harness.calls.copyText.at(-1), 'Gemini问题的回答');
  await harness.get('switchProviderBtn').dispatch('click');
  assert.equal(answers(harness)[0], deepseek);
  assert.equal(answers(harness).includes(gemini), false);
  await controls(deepseek).copy.dispatch('click');
  assert.equal(harness.calls.copyText.at(-1), 'DeepSeek问题的回答');
});
