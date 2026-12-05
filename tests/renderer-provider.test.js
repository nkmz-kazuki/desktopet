const test = require('node:test');
const assert = require('node:assert/strict');
const { rendererHarness, deferred } = require('./renderer-harness');
const modelConfig = require('../src/model-config');

async function loadProviderImages(harness) {
  for (const id of ['petImage', 'petHappyImage', 'petChibiImage', 'petChibiHappyImage',
    'geminiImage', 'geminiHappyImage', 'geminiChibiImage', 'geminiChibiHappyImage']) {
    Object.assign(harness.get(id), { complete: true, naturalWidth: 1024, naturalHeight: 1536 });
  }
  await harness.get('petImage').dispatch('load');
}

test('switching to Gemini changes identity, avatar, model catalog and opens its blank first-use settings', async () => {
  const harness = await rendererHarness({ settings: { petName: '原来的昵称', conversationDirectory: 'D:\\DeepSeek记录', apiKeySet: true } });
  await loadProviderImages(harness);
  harness.get('apiKeyInput').value = 'unsaved-key-must-not-cross-profiles';
  await harness.get('switchProviderBtn').dispatch('click');
  assert.deepEqual(harness.calls.setActiveProvider, ['gemini']);
  assert.equal(harness.saved.providerId, 'gemini');
  assert.equal(harness.get('petVisual').dataset.provider, 'gemini');
  assert.equal(harness.get('avatarImage').getAttribute('src'), '../assets/gemini-avatar.png');
  assert.equal(harness.get('apiKeyLabel').textContent, 'Gemini API Key');
  assert.equal(harness.get('settingsTitle').textContent, 'Gemini 设置');
  assert.equal(harness.get('apiKeyInput').value, '');
  assert.equal(harness.get('conversationDirectoryInput').value, '');
  assert.equal(harness.get('petNameInput').value, 'Gemini');
  assert.equal(harness.get('settingsPanel').classList.contains('open'), true);
  assert.equal(harness.get('modelInput').value, modelConfig.getDefaultModel('gemini'));
  assert.equal(harness.get('switchProviderBtn').getAttribute('aria-label'), '切换到 DeepSeek');
  const choices = modelConfig.getModelOptions('gemini');
  for (let index = 0; index < choices.length; index++) assert.equal(harness.get(`modelInputOption${index}`).dataset.value, choices[index].id);
  await harness.send('这时还不能提交给模型。');
  assert.deepEqual(harness.calls.sendChat, []);
  harness.get('apiKeyInput').value = 'gemini-fixture-key';
  harness.get('conversationDirectoryInput').value = 'D:\\Gemini记录';
  await harness.get('settingsForm').dispatch('submit');
  assert.equal(harness.calls.saveSettings[0].providerId, 'gemini');
  assert.equal(harness.calls.saveSettings[0].modelId, modelConfig.getDefaultModel('gemini'));
  assert.equal(harness.saved.configured, true);
  assert.equal(harness.get('chatPanel').classList.contains('open'), true);
  await harness.get('switchProviderBtn').dispatch('click');
  assert.equal(harness.saved.petName, '原来的昵称');
  assert.equal(harness.saved.conversationDirectory, 'D:\\DeepSeek记录');
  assert.equal(harness.get('avatarImage').getAttribute('src'), '../assets/character.png');
  assert.equal(harness.get('apiKeyInput').value, '');
  assert.equal(harness.get('apiKeyLabel').textContent, 'DeepSeek API Key');
});

test('each provider restores its own visible messages and reuses one dropdown without accumulating handlers', async () => {
  const harness = await rendererHarness({ profiles: { gemini: { configured: true, apiKeySet: true, conversationDirectory: 'D:\\Gemini' } } });
  await loadProviderImages(harness);
  await harness.send('DeepSeek 的提问。');
  await harness.flush();
  await harness.get('switchProviderBtn').dispatch('click');
  assert.equal(harness.get('messages').children.some(row => row.children[0]?.textContent === 'DeepSeek 的提问。'), false);
  await harness.send('Gemini 的提问。');
  await harness.flush();
  await harness.get('switchProviderBtn').dispatch('click');
  assert.equal(harness.get('messages').children.some(row => row.children[0]?.textContent === 'DeepSeek 的提问。'), true);
  assert.equal(harness.get('messages').children.some(row => row.children[0]?.textContent === 'Gemini 的提问。'), false);
  for (let index = 0; index < 6; index++) await harness.get('switchProviderBtn').dispatch('click');
  assert.equal(harness.get('modelInputTrigger').listeners.get('click').length, 1);
  assert.equal(harness.get('modelInputOption1').dataset.value, 'deepseek-v4-pro');
});

test('a pending answer prevents provider switching while the elapsed clock and original form keep working', async () => {
  const response = deferred();
  const harness = await rendererHarness({ settings: { providerId: 'gemini', petName: 'Gemini', configured: true, petForm: 'chibi' }, sendChat: () => response.promise });
  await loadProviderImages(harness);
  await harness.send('想一想。');
  assert.equal(harness.get('switchProviderBtn').disabled, true);
  await harness.get('switchProviderBtn').dispatch('click');
  assert.deepEqual(harness.calls.setActiveProvider, []);
  await harness.advance(2000);
  assert.equal(harness.get('thinkingElapsed').textContent, '已思考 00:02');
  assert.equal(harness.get('petVisual').dataset.provider, 'gemini');
  assert.equal(harness.get('petVisual').dataset.petForm, 'original');
  assert.equal(harness.get('petVisual').classList.contains('happy'), true);
  response.resolve({ kind: 'model', text: '想好了。' });
  await harness.flush();
  assert.equal(harness.get('switchProviderBtn').disabled, false);
  assert.equal(harness.get('petVisual').classList.contains('happy'), false);
});

test('unavailable assets or a failed backend switch keep the current provider and release the switch button', async () => {
  for (const providerError of [undefined, '暂时无法切换。']) {
    const harness = await rendererHarness({ providerError });
    if (providerError) await loadProviderImages(harness);
    await harness.get('switchProviderBtn').dispatch('click');
    assert.equal(harness.saved.providerId, 'deepseek');
    assert.equal(harness.get('petVisual').dataset.provider, 'deepseek');
    assert.equal(harness.get('switchProviderBtn').disabled, false);
    assert.equal(harness.get('chatPanel').classList.contains('open'), true);
  }
});

test('Gemini alpha maps use the persistent base sprite without expression or registration drift', async () => {
  const images = [];
  const transforms = [];
  const harness = await rendererHarness({ canvasContext: {
    drawImage: image => images.push(image.id), save() {}, restore() {},
    setTransform: (...matrix) => transforms.push(matrix), getImageData: () => ({ data: [0, 0, 0, 255] }),
  } });
  await loadProviderImages(harness);
  const drawnBeforeSwitch = images.length;
  const transformsBeforeSwitch = transforms.length;
  await harness.get('switchProviderBtn').dispatch('click');
  assert.deepEqual(images.slice(drawnBeforeSwitch), ['geminiImage']);
  assert.equal(transforms.length, transformsBeforeSwitch);
});
