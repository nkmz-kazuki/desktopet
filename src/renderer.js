const api = window.petAPI;
const modelConfig = window.modelConfig;
const FLOATING_BUBBLE_ENABLED = false;
const queryParams = new URLSearchParams(window.location.search);
if (queryParams.has('preview')) document.body.classList.add('preview');

const els = {
  chatPanel: document.querySelector('#chatPanel'),
  settingsPanel: document.querySelector('#settingsPanel'),
  contextToolbar: document.querySelector('#contextToolbar'),
  petVisual: document.querySelector('#petVisual'),
  petImage: document.querySelector('#petImage'),
  petHappyImage: document.querySelector('#petHappyImage'),
  petChibiImage: document.querySelector('#petChibiImage'),
  petChibiHappyImage: document.querySelector('#petChibiHappyImage'),
  geminiImage: document.querySelector('#geminiImage'),
  geminiHappyImage: document.querySelector('#geminiHappyImage'),
  geminiChibiImage: document.querySelector('#geminiChibiImage'),
  geminiChibiHappyImage: document.querySelector('#geminiChibiHappyImage'),
  avatarImage: document.querySelector('#avatarImage'),
  switchProviderBtn: document.querySelector('#switchProviderBtn'),
  clearChatBtn: document.querySelector('#clearChatBtn'),
  settingsTitle: document.querySelector('#settingsTitle'),
  apiKeyLabel: document.querySelector('#apiKeyLabel'),
  speechBubble: document.querySelector('#speechBubble'),
  bubbleText: document.querySelector('#bubbleText'),
  sparkles: document.querySelector('#sparkles'),
  messages: document.querySelector('#messages'),
  chatForm: document.querySelector('#chatForm'),
  chatInput: document.querySelector('#chatInput'),
  sendBtn: document.querySelector('#sendBtn'),
  voiceBtn: document.querySelector('#voiceBtn'),
  settingsForm: document.querySelector('#settingsForm'),
  settingsFeedback: document.querySelector('#settingsFeedback'),
  petNameInput: document.querySelector('#petNameInput'),
  cityInput: document.querySelector('#cityInput'),
  apiKeyInput: document.querySelector('#apiKeyInput'),
  modelInput: document.querySelector('#modelInput'),
  proactiveInput: document.querySelector('#proactiveInput'),
  voiceInput: document.querySelector('#voiceInput'),
  alwaysOnTopInput: document.querySelector('#alwaysOnTopInput'),
  launchInput: document.querySelector('#launchInput'),
  conversationDirectoryInput: document.querySelector('#conversationDirectoryInput'),
};

const OPACITY_FIELDS = {
  petOpacity: ['--pet-opacity', 100],
  chatOpacity: ['--chat-opacity', 80],
  messageOpacity: ['--message-opacity', 88],
  inputOpacity: ['--input-opacity', 92],
  textOpacity: ['--text-opacity', 100],
  bubbleOpacity: ['--bubble-opacity', 50],
};

let settings = {
  providerId: 'deepseek',
  petName: 'Desktopet',
  petForm: 'original',
  city: '上海',
  modelId: modelConfig.DEFAULT_MODEL,
  proactiveEnabled: true,
  voiceEnabled: false,
  scale: 0.78,
  ...Object.fromEntries(Object.entries(OPACITY_FIELDS).map(([name, [, value]]) => [name, value])),
};
let bubbleTimer;
let happyPoseTimer;
let petClickTimer;
let petFormSwitching = false;
let lastPetPointerWasClick = false;
let modelPoseActive = false;
let chatBusy = false;
let providerSwitching = false;
const providerMessages = new Map();
const answerActions = new WeakMap();
let voiceStarting = false;
let lastReminderAt = Date.now();
let greetingIndex = 0;
let ignoringMouse = true;
let dragState = null;
let alphaCanvas;
let alphaContext;
let settingsSelects = [];
let desktopLayout = null;
let lastRequestedScale = null;

const COMPANION_GREETING_INTERVAL_MS = 60 * 1000;
const PET_DOUBLE_CLICK_INTERVAL_MS = 500;
const proactiveLines = [
  '老师，我在这里。',
  '老师，今天也一起加油吧。',
  '老师，要不要聊两句？',
  '老师，见到你真好。',
  '老师，记得偶尔眨眨眼。',
  '老师，忙得怎么样啦？',
  '老师，今天有没有遇到开心的小事？',
  '老师，先把手边这一件做完就好。',
  '老师，喝口水吧，我陪你歇一小会儿。',
  '老师，窗外现在是什么颜色呢？',
  '老师，要不要伸个懒腰？',
  '老师，有什么想法都可以慢慢说。',
  '老师，给今天的自己一点耐心。',
  '老师，需要我陪你梳理思路吗？',
  '老师，一点点进展也值得记下来。',
  '老师，我在这里等你叫我。',
  '老师，忙完这一段，记得看看远处。',
  '老师，想听点轻松的话题吗？',
  '老师，今天最想完成哪件小事？',
  '老师，肩膀放松一点，深呼吸。',
  '老师，要不要把灵感先记下来？',
  '老师，这段旅程我陪着你。',
  '老师，愿今天的风也温柔一点。',
];

const initialGreetings = [
  'Hi，我是 {name}，今天从哪里开始？',
  '嗨，我是 {name}。今天想先做哪件事？',
  'Hi，我是 {name}，现在想聊些什么？',
  '见到你啦，今天想从哪里开始？',
];

const speechInitialGreetings = [
  '今天从哪里开始？',
  '今天想先做哪件事？',
  '现在想聊些什么？',
  '今天也一起慢慢来吧。',
];

function randomInitialGreeting() {
  return initialGreetings[Math.floor(Math.random() * initialGreetings.length)].replace('{name}', settings.petName);
}

function setMouseIgnore(ignore) {
  if (ignoringMouse === ignore) return;
  ignoringMouse = ignore;
  api?.setIgnoreMouse(ignore);
}

function petImages(form = settings.petForm, providerId = settings.providerId) {
  if (providerId === 'gemini') return form === 'chibi'
    ? [els.geminiChibiImage, els.geminiChibiHappyImage]
    : [els.geminiImage, els.geminiHappyImage];
  return form === 'chibi'
    ? [els.petChibiImage, els.petChibiHappyImage]
    : [els.petImage, els.petHappyImage];
}

function isOpaquePixel(clientX, clientY) {
  const [image, happyImage] = petImages();
  if (!alphaContext || !alphaCanvas || !image.complete || !happyImage.complete) return false;
  const rect = els.petVisual.getBoundingClientRect();
  if (![clientX, clientY, rect.left, rect.top, rect.width, rect.height].every(Number.isFinite)
      || rect.width <= 0 || rect.height <= 0) return false;
  const x = Math.floor((clientX - rect.left) / rect.width * image.naturalWidth);
  const y = Math.floor((clientY - rect.top) / rect.height * image.naturalHeight);
  if (x < 0 || x >= alphaCanvas.width || y < 0 || y >= alphaCanvas.height) return false;
  try {
    return alphaContext.getImageData(x, y, 1, 1).data[3] > 18;
  } catch {
    alphaCanvas = null;
    alphaContext = null;
    return false;
  }
}

function prepareAlphaMap() {
  alphaCanvas = null;
  alphaContext = null;
  const [image, happyImage] = petImages();
  if (!image.complete || !happyImage.complete) return;
  const imageWidth = image.naturalWidth;
  const imageHeight = image.naturalHeight;
  if (![imageWidth, imageHeight, happyImage.naturalWidth, happyImage.naturalHeight]
    .every((value) => Number.isFinite(value) && value > 0)) return;
  try {
    const happyStyle = window.getComputedStyle(happyImage);
    const displayWidth = parseFloat(happyStyle.width);
    const displayHeight = parseFloat(happyStyle.height);
    if (![displayWidth, displayHeight].every((value) => Number.isFinite(value) && value > 0)) return;
    const registration = new DOMMatrixReadOnly(happyStyle.transform);
    if (![registration.a, registration.b, registration.c, registration.d, registration.e, registration.f]
      .every(Number.isFinite)) return;
    const offsetX = registration.e * imageWidth / displayWidth;
    const offsetY = registration.f * imageHeight / displayHeight;
    const canvas = document.createElement('canvas');
    canvas.width = imageWidth + Math.max(0, Math.ceil(offsetX));
    canvas.height = imageHeight + Math.max(0, Math.ceil(offsetY));
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return;
    context.drawImage(image, 0, 0);
    if (settings.providerId !== 'gemini') {
      context.save();
      context.setTransform(
        registration.a, registration.b, registration.c, registration.d,
        offsetX, offsetY,
      );
      context.drawImage(happyImage, 0, 0, imageWidth, imageHeight);
      context.restore();
    }
    alphaCanvas = canvas;
    alphaContext = context;
  } catch {
    // Keep the transparent window click-through if its image pixels cannot be read.
  }
}

function updateMousePassThrough(event) {
  const target = document.elementFromPoint(event.clientX, event.clientY);
  const overPanel = Boolean(target?.closest('.side-panel.open, .settings-panel.open, .context-toolbar.open'));
  const overPet = isOpaquePixel(event.clientX, event.clientY);
  setMouseIgnore(!(overPanel || overPet || dragState));
}

function applySettings(next) {
  const previousForm = settings.petForm;
  const previousProvider = settings.providerId;
  settings = { ...settings, ...next };
  settings.providerId = settings.providerId === 'gemini' ? 'gemini' : 'deepseek';
  const providerLabel = settings.providerId === 'gemini' ? 'Gemini' : 'DeepSeek';
  document.documentElement.dataset.provider = settings.providerId;
  els.petVisual.dataset.provider = settings.providerId;
  settings.petForm = modelConfig.getVisiblePetForm(settings.petForm);
  els.petVisual.dataset.petForm = settings.petForm;
  els.avatarImage.setAttribute('src', settings.providerId === 'gemini' ? '../assets/gemini-avatar.png' : '../assets/character.png');
  els.apiKeyLabel.textContent = `${providerLabel} API Key`;
  els.settingsTitle.textContent = `${providerLabel} 设置`;
  const switchLabel = `切换到 ${settings.providerId === 'gemini' ? 'DeepSeek' : 'Gemini'}`;
  els.switchProviderBtn.setAttribute('title', switchLabel);
  els.switchProviderBtn.setAttribute('aria-label', switchLabel);
  if (settings.petForm !== previousForm || settings.providerId !== previousProvider) prepareAlphaMap();
  settings.modelId = modelConfig.normalizeModelId(settings.modelId, settings.providerId);
  if (settings.providerId !== previousProvider) settingsSelects[0]?.setOptions(modelConfig.getModelOptions(settings.providerId));
  applyVisualSettings(settings);
  syncPetName(settings.petName);
  syncModelSettings();
}

function applyVisualSettings(values) {
  const requestedScale = Number(values.scale || 0.78);
  document.documentElement.style.setProperty('--pet-scale', String(requestedScale));
  if (api.previewScale && requestedScale !== lastRequestedScale) {
    lastRequestedScale = requestedScale;
    api.previewScale(requestedScale);
  } else if (desktopLayout && requestedScale === lastRequestedScale) {
    document.documentElement.style.setProperty('--pet-scale', String(desktopLayout.scale));
  }
  for (const [name, [variable, fallback]] of Object.entries(OPACITY_FIELDS)) {
    const value = Number(values[name] ?? fallback);
    document.documentElement.style.setProperty(variable, String(Math.max(0, Math.min(100, value)) / 100));
  }
}

function previewVisualSettings() {
  const values = { scale: settings.scale };
  for (const name of Object.keys(OPACITY_FIELDS)) {
    values[name] = Number(document.querySelector(`#${name}Input`).value);
    document.querySelector(`#${name}Value`).textContent = `${values[name]}%`;
  }
  applyVisualSettings(values);
}

function syncPetName(name) {
  const fallbackName = settings.providerId === 'gemini' ? 'Gemini' : 'Desktopet';
  const cleanName = String(name || fallbackName).trim() || fallbackName;
  document.querySelectorAll('[data-pet-name]').forEach((element) => {
    element.textContent = cleanName;
  });
  document.querySelectorAll('[data-pet-name-placeholder]').forEach((element) => {
    element.placeholder = element.dataset.petNamePlaceholder.replace('{name}', cleanName);
  });
  document.title = 'Desktopet';
}

function speak(text) {
  if (!settings.voiceEnabled || !('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(String(text).replace(/[*#`]/g, '').slice(0, 180));
  utterance.lang = 'zh-CN';
  utterance.rate = 1.03;
  utterance.pitch = 1.08;
  window.speechSynthesis.speak(utterance);
}

function showBubble(text, { duration = 7500, voice = false } = {}) {
  clearTimeout(bubbleTimer);
  bubbleTimer = null;
  els.bubbleText.textContent = String(text ?? '');
  if (!FLOATING_BUBBLE_ENABLED) {
    els.speechBubble.classList.remove('visible');
    return;
  }
  els.speechBubble.classList.add('visible');
  if (voice) speak(text);
  bubbleTimer = setTimeout(() => els.speechBubble.classList.remove('visible'), duration);
}

function showSettingsFeedback(text = '', { error = false } = {}) {
  const message = String(text ?? '');
  els.settingsFeedback.setAttribute('role', error ? 'alert' : 'status');
  els.settingsFeedback.setAttribute('aria-live', error ? 'assertive' : 'polite');
  els.settingsFeedback.classList.toggle('error', error);
  els.settingsFeedback.textContent = message;
  els.settingsFeedback.hidden = !message;
}

function sparkle(clientX, clientY) {
  const stageRect = document.querySelector('#petStage').getBoundingClientRect();
  for (let index = 0; index < 9; index += 1) {
    const spark = document.createElement('i');
    spark.className = 'spark';
    spark.style.left = `${clientX - stageRect.left}px`;
    spark.style.top = `${clientY - stageRect.top}px`;
    spark.style.setProperty('--dx', `${Math.round((Math.random() - .5) * 125)}px`);
    spark.style.setProperty('--dy', `${Math.round(-25 - Math.random() * 90)}px`);
    els.sparkles.appendChild(spark);
    setTimeout(() => spark.remove(), 1000);
  }
}

function animateHello() {
  els.petVisual.classList.remove('hello');
  void els.petVisual.offsetWidth;
  els.petVisual.classList.add('hello');
  setTimeout(() => els.petVisual.classList.remove('hello'), 680);
}

function updateHappyPose() {
  els.petVisual.classList.toggle('happy', modelPoseActive || Boolean(happyPoseTimer));
}

function showHappyPose(duration = 800) {
  clearTimeout(happyPoseTimer);
  happyPoseTimer = setTimeout(() => {
    happyPoseTimer = null;
    updateHappyPose();
  }, duration);
  updateHappyPose();
}

function clearPetClick() {
  clearTimeout(petClickTimer);
  petClickTimer = null;
}

async function togglePetForm(event) {
  event.preventDefault();
  clearPetClick();
  if (!modelConfig.CHIBI_ENABLED) return;
  if (petFormSwitching || providerSwitching || dragState || !lastPetPointerWasClick || event.button > 0) return;
  petFormSwitching = true;
  const petForm = settings.petForm === 'chibi' ? 'original' : 'chibi';
  try {
    await Promise.all(petImages(petForm).map(async (image) => {
      if (typeof image.decode === 'function') {
        try { await image.decode(); } catch {
          throw new Error('人物形象暂时无法加载，请重新打开后再试。');
        }
      }
      if (!image.complete || image.naturalWidth <= 0 || image.naturalHeight <= 0) {
        throw new Error('人物形象暂时无法加载，请重新打开后再试。');
      }
    }));
    const { petLayout, ...updatedSettings } = await api.setPetForm(petForm);
    applySettings(updatedSettings);
    applyDesktopLayout(petLayout);
  } catch (error) {
    addMessage('system', error.message || '暂时无法切换人物形象，请稍后再试。');
    openChat();
  } finally {
    petFormSwitching = false;
  }
}

function holdHappyPose(active) {
  modelPoseActive = Boolean(active);
  updateHappyPose();
}

async function switchProvider() {
  if (chatBusy || providerSwitching || voiceStarting || petFormSwitching || dragState) return;
  providerSwitching = true;
  syncAnswerActions();
  els.switchProviderBtn.disabled = true;
  clearPetClick();
  closeSettingsSelects(true);
  const targetProvider = settings.providerId === 'gemini' ? 'deepseek' : 'gemini';
  try {
    const images = modelConfig.CHIBI_ENABLED
      ? [...petImages('original', targetProvider), ...petImages('chibi', targetProvider)]
      : petImages('original', targetProvider);
    await Promise.all(images.map(async image => {
      if (typeof image.decode === 'function') {
        try { await image.decode(); } catch { throw new Error('人物形象暂时无法加载，请稍后再试。'); }
      }
      if (!image.complete || image.naturalWidth <= 0 || image.naturalHeight <= 0) throw new Error('人物形象暂时无法加载，请稍后再试。');
    }));
    const updated = await api.setActiveProvider(targetProvider);
    const { petLayout, ...next } = updated;
    providerMessages.set(settings.providerId, Array.from(els.messages.children));
    clearTimeout(happyPoseTimer);
    happyPoseTimer = null;
    applySettings(next);
    applyDesktopLayout(petLayout);
    updateHappyPose();
    els.apiKeyInput.value = '';
    els.messages.replaceChildren(...(providerMessages.get(settings.providerId) || []));
    if (!els.messages.children.length) addMessage('assistant', randomInitialGreeting());
    els.messages.scrollTop = els.messages.scrollHeight;
    showSettingsFeedback();
    if (settings.configured === false) openSettings();
    else openChat();
  } catch (error) {
    addMessage('system', error.message || '暂时无法切换，请稍后再试。');
    openChat();
  } finally {
    providerSwitching = false;
    els.switchProviderBtn.disabled = chatBusy;
    syncAnswerActions();
  }
}

const ANSWER_ICONS = {
  regenerate: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5M6.1 7a7 7 0 0 1 11.6-1L20 9M4 15l2.3 3A7 7 0 0 0 17.9 17"/></svg>',
  copy: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h3"/></svg>',
  copied: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg>',
};

function syncAnswerActions() {
  for (const row of Array.from(els.messages.children)) {
    const actions = answerActions.get(row);
    if (actions) actions.regenerate.disabled = chatBusy || providerSwitching;
  }
}

function showAnswerFeedback(row, text = '') {
  const actions = answerActions.get(row);
  if (!actions) return;
  if (!text) {
    actions.feedback?.remove();
    actions.feedback = null;
    return;
  }
  if (!actions.feedback) {
    actions.feedback = document.createElement('div');
    actions.feedback.className = 'answer-feedback';
    actions.feedback.setAttribute('role', 'status');
    row.appendChild(actions.feedback);
  }
  actions.feedback.textContent = text;
}

function attachAnswerActions(row, bubble) {
  row.classList.add('has-actions');
  const toolbar = document.createElement('div');
  toolbar.className = 'message-actions';
  const buttons = {};
  for (const [name, label] of [['regenerate', '重新生成'], ['copy', '复制']]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `answer-action answer-${name}`;
    button.setAttribute('title', name === 'regenerate' ? '重新生成，从这条回答继续对话' : label);
    button.setAttribute('aria-label', label);
    button.innerHTML = ANSWER_ICONS[name];
    toolbar.appendChild(button);
    buttons[name] = button;
  }
  answerActions.set(row, buttons);
  buttons.regenerate.disabled = chatBusy || providerSwitching;
  buttons.regenerate.addEventListener('click', () => regenerateAnswer(row));
  buttons.copy.addEventListener('click', async () => {
    if (buttons.copy.disabled) return;
    buttons.copy.disabled = true;
    showAnswerFeedback(row);
    try {
      await api.copyText(bubble.textContent);
      clearTimeout(buttons.copyTimer);
      buttons.copy.innerHTML = ANSWER_ICONS.copied;
      buttons.copy.classList.add('copied');
      buttons.copy.setAttribute('aria-label', '已复制');
      buttons.copyTimer = setTimeout(() => {
        buttons.copy.innerHTML = ANSWER_ICONS.copy;
        buttons.copy.classList.remove('copied');
        buttons.copy.setAttribute('aria-label', '复制');
      }, 1600);
    } catch (error) {
      showAnswerFeedback(row, error.message || '复制失败，请重试。');
    } finally {
      buttons.copy.disabled = false;
    }
  });
  row.appendChild(toolbar);
}

function addMessage(role, text, id = '', { turnId, kind = 'model' } = {}) {
  const row = document.createElement('div');
  row.className = `message ${role}`;
  if (id) row.id = id;
  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  bubble.textContent = text;
  row.appendChild(bubble);
  if (role.startsWith('assistant') && turnId) {
    row.dataset.turnId = turnId;
    row.dataset.answerKind = kind;
    attachAnswerActions(row, bubble);
  }
  els.messages.appendChild(row);
  els.messages.scrollTop = els.messages.scrollHeight;
  return row;
}

function addTyping(usesModel = true) {
  const row = document.createElement('div');
  row.className = 'message assistant';
  row.id = 'typingMessage';
  const bubble = document.createElement('div');
  bubble.className = 'bubble thinking-status';
  const dots = document.createElement('span');
  dots.className = 'typing-dots';
  dots.setAttribute('aria-hidden', 'true');
  dots.innerHTML = '<i></i><i></i><i></i>';
  const elapsed = document.createElement('span');
  elapsed.id = 'thinkingElapsed';
  elapsed.className = 'thinking-elapsed';
  elapsed.setAttribute('role', 'timer');
  elapsed.setAttribute('aria-live', 'off');
  bubble.appendChild(dots);
  bubble.appendChild(elapsed);
  row.appendChild(bubble);
  els.messages.appendChild(row);
  const startedAt = Date.now();
  const updateElapsed = () => {
    const seconds = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor(seconds / 60) % 60;
    const clock = [hours ? String(hours).padStart(2, '0') : null,
      String(minutes).padStart(2, '0'), String(seconds % 60).padStart(2, '0')].filter(part => part !== null).join(':');
    elapsed.textContent = `${usesModel ? '已思考' : '已等待'} ${clock}`;
  };
  updateElapsed();
  const timer = setInterval(() => {
    if (document.querySelector('#typingMessage') !== row) {
      clearInterval(timer);
      return;
    }
    updateElapsed();
  }, 1000);
  els.messages.scrollTop = els.messages.scrollHeight;
  return () => {
    clearInterval(timer);
    row.remove();
  };
}

function openChat() {
  closeSettingsSelects(true);
  applyVisualSettings(settings);
  els.settingsPanel.classList.remove('open');
  els.chatPanel.classList.add('open');
  setMouseIgnore(false);
  els.chatInput.focus();
}

function toggleChat() {
  hideContextToolbar();
  if (els.chatPanel.classList.contains('open')) {
    els.chatPanel.classList.remove('open');
    els.chatInput.blur();
    return;
  }
  openChat();
}

function closePanels() {
  closeSettingsSelects(true);
  applyVisualSettings(settings);
  els.chatPanel.classList.remove('open');
  els.settingsPanel.classList.remove('open');
}

function hideContextToolbar() {
  els.contextToolbar.classList.remove('open');
}

function showContextToolbar(event) {
  closeSettingsSelects();
  const width = els.contextToolbar.offsetWidth;
  const height = els.contextToolbar.offsetHeight;
  const visible = desktopLayout?.visibleBounds || { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight };
  const minX = visible.x + 4;
  const minY = visible.y + 4;
  const maxX = Math.max(minX, visible.x + visible.width - width - 4);
  const maxY = Math.max(minY, visible.y + visible.height - height - 4);
  const x = Math.max(minX, Math.min(maxX, event.clientX + 8));
  const y = Math.max(minY, Math.min(maxY, event.clientY + 8));
  els.contextToolbar.style.left = `${x}px`;
  els.contextToolbar.style.top = `${y}px`;
  els.contextToolbar.classList.add('open');
  setMouseIgnore(false);
}

function populateSettingsForm() {
  els.petNameInput.value = settings.petName || '';
  els.cityInput.value = settings.city || '';
  els.apiKeyInput.value = '';
  els.apiKeyInput.placeholder = settings.apiKeySet ? '已安全保存；留空即不修改' : settings.providerId === 'gemini' ? '输入 Gemini API Key' : 'sk-…';
  syncModelSettings();
  for (const [name, [, fallback]] of Object.entries(OPACITY_FIELDS)) {
    const value = settings[name] ?? fallback;
    document.querySelector(`#${name}Input`).value = String(value);
    document.querySelector(`#${name}Value`).textContent = `${value}%`;
  }
  els.conversationDirectoryInput.value = settings.conversationDirectory || '';
  els.proactiveInput.checked = Boolean(settings.proactiveEnabled);
  els.voiceInput.checked = Boolean(settings.voiceEnabled);
  els.alwaysOnTopInput.checked = Boolean(settings.alwaysOnTop);
  els.launchInput.checked = Boolean(settings.launchAtLogin);
}

function openSettings() {
  closeSettingsSelects();
  hideContextToolbar();
  showSettingsFeedback();
  populateSettingsForm();
  els.chatPanel.classList.remove('open');
  els.settingsPanel.classList.add('open');
  setMouseIgnore(false);
}

function formatWeather(weather) {
  const region = weather.region && weather.region !== weather.city ? ` · ${weather.region}` : '';
  return `${weather.city}${region}现在 ${weather.condition}，${weather.temperature}℃，体感 ${weather.feelsLike}℃。\n今天 ${weather.low}～${weather.high}℃，降水概率 ${weather.rainChance}%。`;
}

async function showWeather(force = false, addToChat = false) {
  showBubble('我正在看看窗外的天气…', { duration: 5000 });
  try {
    const weather = await api.getWeather(force);
    const message = formatWeather(weather);
    showBubble(message, { duration: 10500, voice: addToChat });
    if (addToChat) addMessage('assistant', message);
    return weather;
  } catch (error) {
    const message = error.message || '天气暂时迷路了，稍后再试试。';
    showBubble(message);
    if (addToChat) addMessage('system', message);
    return null;
  }
}

function isWeatherQuestion(message) {
  return window.chatIntent.isWeatherQuestion(message, settings.city);
}

function isTimeQuestion(message) {
  return window.chatIntent.isTimeQuestion(message);
}

async function sendChat(message) {
  const value = String(message || '').trim();
  if (!value || chatBusy || providerSwitching) return;
  if (settings.providerId === 'gemini' && settings.configured === false) {
    openSettings();
    return;
  }
  openChat();
  const questionRow = addMessage('user', value);
  els.chatInput.value = '';
  els.chatInput.style.height = 'auto';

  const usesModel = !isWeatherQuestion(value) && !isTimeQuestion(value);
  await requestAnswer(() => api.sendChat(value), {
    usesModel,
    onSuccess(result) {
      if (result.turnId) questionRow.dataset.turnId = result.turnId;
      addMessage(result.kind === 'model' ? 'assistant answer' : 'assistant', result.text, '', result);
    },
  });
}

async function regenerateAnswer(row) {
  if (chatBusy || providerSwitching || !row.dataset.turnId || !els.messages.contains(row)) return;
  const bubble = row.children[0];
  showAnswerFeedback(row);
  await requestAnswer(() => api.regenerateChat(row.dataset.turnId), {
    usesModel: row.dataset.answerKind === 'model',
    onSuccess(result) {
      const rows = Array.from(els.messages.children);
      for (const later of rows.slice(rows.indexOf(row) + 1)) later.remove();
      bubble.textContent = result.text;
      row.dataset.answerKind = result.kind;
      const actions = answerActions.get(row);
      clearTimeout(actions.copyTimer);
      actions.copy.innerHTML = ANSWER_ICONS.copy;
      actions.copy.classList.remove('copied');
      actions.copy.setAttribute('aria-label', '复制');
      els.messages.scrollTop = els.messages.scrollHeight;
    },
    onError(message) { showAnswerFeedback(row, message); },
  });
}

async function requestAnswer(request, { usesModel, onSuccess, onError }) {
  chatBusy = true;
  els.sendBtn.disabled = true;
  els.clearChatBtn.disabled = true;
  els.switchProviderBtn.disabled = true;
  syncAnswerActions();
  if (usesModel) {
    holdHappyPose(true);
    els.petVisual.classList.add('thinking');
    showBubble('老师，让我想想...', { duration: 175000 });
  }
  const stopTyping = addTyping(usesModel);
  try {
    const result = await request();
    stopTyping();
    if (result.error) {
      if (result.archiveError) addMessage('system', result.archiveError);
      throw new Error(result.error);
    }
    if (typeof result.text !== 'string' || !result.text.trim()) throw new Error('暂时没有收到完整回答，请重试。');
    onSuccess(result);
    if (result.archiveError) addMessage('system', result.archiveError);
    showBubble(result.kind === 'model' ? '老师，complete！' : result.text, {
      duration: result.kind === 'model' ? 5200 : 10500, voice: true,
    });
  } catch (error) {
    stopTyping();
    const message = error.message || '暂时没能连上聊天服务，请稍后再试。';
    if (onError) onError(message);
    else addMessage('system', message);
    showBubble(message, { duration: 9500 });
    if (/API Key|401|authentication/i.test(message)) setTimeout(openSettings, 700);
  } finally {
    chatBusy = false;
    els.sendBtn.disabled = false;
    els.clearChatBtn.disabled = false;
    els.switchProviderBtn.disabled = providerSwitching;
    syncAnswerActions();
    els.petVisual.classList.remove('thinking');
    holdHappyPose(false);
    els.chatInput.focus();
  }
}

async function startVoiceInput() {
  if (voiceStarting || providerSwitching) return;
  voiceStarting = true;
  els.voiceBtn.disabled = true;
  els.switchProviderBtn.disabled = true;
  els.chatInput.focus();
  try {
    await api.startVoiceInput();
  } catch (error) {
    addMessage('system', error.message || '暂时无法打开语音输入，请检查麦克风和 Windows 语音设置。');
  } finally {
    voiceStarting = false;
    els.voiceBtn.disabled = false;
    els.switchProviderBtn.disabled = chatBusy || providerSwitching;
  }
}

function inQuietHours(date = new Date()) {
  const hour = date.getHours();
  const start = Number(settings.quietStart ?? 23);
  const end = Number(settings.quietEnd ?? 8);
  if (start === end) return false;
  return start < end ? hour >= start && hour < end : hour >= start || hour < end;
}

function proactiveTick() {
  if (!FLOATING_BUBBLE_ENABLED || !settings.proactiveEnabled || inQuietHours() || chatBusy) return;
  if (Date.now() - lastReminderAt < COMPANION_GREETING_INTERVAL_MS) return;
  lastReminderAt = Date.now();
  const template = proactiveLines[greetingIndex];
  greetingIndex = (greetingIndex + 1) % proactiveLines.length;
  showBubble(template, { duration: 8500, voice: true });
  animateHello();
}

async function saveSettings(event) {
  event.preventDefault();
  closeSettingsSelects();
  showSettingsFeedback();
  const next = {
    providerId: settings.providerId,
    petName: els.petNameInput.value,
    city: els.cityInput.value,
    apiKey: els.apiKeyInput.value,
    modelId: modelConfig.normalizeModelId(els.modelInput.value, settings.providerId),
    ...(FLOATING_BUBBLE_ENABLED ? {
      proactiveEnabled: els.proactiveInput.checked,
      voiceEnabled: els.voiceInput.checked,
    } : {}),
    alwaysOnTop: els.alwaysOnTopInput.checked,
    launchAtLogin: els.launchInput.checked,
    quietStart: settings.quietStart ?? 23,
    quietEnd: settings.quietEnd ?? 8,
    conversationDirectory: els.conversationDirectoryInput.value,
    ...Object.fromEntries(Object.keys(OPACITY_FIELDS)
      .filter((name) => FLOATING_BUBBLE_ENABLED || name !== 'bubbleOpacity')
      .map((name) => [name, Number(document.querySelector(`#${name}Input`).value)])),
  };
  try {
    const saved = await api.saveSettings(next);
    applySettings(saved);
    closeSettingsSelects(true);
    els.settingsPanel.classList.remove('open');
    if (settings.providerId === 'gemini') openChat();
    showBubble('设置保存好了。', { duration: 5200 });
  } catch (error) {
    showSettingsFeedback(error.message || '设置保存失败了。', { error: true });
  }
}

function beginDrag(event) {
  if (event.button !== 0 || providerSwitching) return;
  lastPetPointerWasClick = false;
  dragState = { screenX: event.screenX, screenY: event.screenY, moved: 0 };
  els.petVisual.classList.add('dragging');
  els.petVisual.setPointerCapture(event.pointerId);
  setMouseIgnore(false);
}

function moveDrag(event) {
  if (!dragState) return;
  const dx = event.screenX - dragState.screenX;
  const dy = event.screenY - dragState.screenY;
  if (dx || dy) {
    api.moveBy(dx, dy);
    dragState.screenX = event.screenX;
    dragState.screenY = event.screenY;
    dragState.moved += Math.abs(dx) + Math.abs(dy);
    if (dragState.moved >= 8) clearPetClick();
  }
}

function endDrag(event) {
  if (!dragState) return;
  const moved = dragState.moved;
  dragState = null;
  els.petVisual.classList.remove('dragging');
  try { els.petVisual.releasePointerCapture(event.pointerId); } catch { /* already released */ }
  if (event.type !== 'pointercancel' && moved < 8) {
    lastPetPointerWasClick = true;
    sparkle(event.clientX, event.clientY);
    showHappyPose(800);
    clearPetClick();
    if (!modelConfig.CHIBI_ENABLED) {
      toggleChat();
      return;
    }
    petClickTimer = setTimeout(() => {
      petClickTimer = null;
      toggleChat();
    }, PET_DOUBLE_CLICK_INTERVAL_MS);
  } else {
    clearPetClick();
  }
}

function wireEvents() {
  for (const image of ['deepseek', 'gemini'].flatMap(provider => [...petImages('original', provider), ...petImages('chibi', provider)])) {
    image.addEventListener('load', prepareAlphaMap);
    image.addEventListener('error', prepareAlphaMap);
  }
  if (els.petImage.complete && els.petHappyImage.complete) prepareAlphaMap();
  window.addEventListener('mousemove', updateMousePassThrough);
  window.addEventListener('blur', () => {
    if (!els.chatPanel.classList.contains('open') && !els.settingsPanel.classList.contains('open') && !els.contextToolbar.classList.contains('open')) {
      setMouseIgnore(true);
    }
  });

  els.petVisual.addEventListener('pointerdown', beginDrag);
  els.petVisual.addEventListener('pointermove', moveDrag);
  els.petVisual.addEventListener('pointerup', endDrag);
  els.petVisual.addEventListener('pointercancel', endDrag);
  els.petVisual.addEventListener('dblclick', togglePetForm);
  els.petVisual.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    clearPetClick();
    showContextToolbar(event);
  });

  document.addEventListener('pointerdown', (event) => {
    if (!event.target.closest('.context-toolbar')) hideContextToolbar();
  });
  document.querySelector('#contextSettingsBtn').addEventListener('click', openSettings);
  document.querySelector('#contextHideBtn').addEventListener('click', () => {
    hideContextToolbar();
    closePanels();
    api.hide();
  });
  document.querySelector('#contextQuitBtn').addEventListener('click', () => api.quit());
  document.querySelector('#closeChatBtn').addEventListener('click', closePanels);
  document.querySelector('#closeSettingsBtn').addEventListener('click', closePanels);
  els.switchProviderBtn.addEventListener('click', switchProvider);
  els.clearChatBtn.addEventListener('click', async () => {
    if (chatBusy || providerSwitching) return;
    await api.clearChat();
    els.messages.replaceChildren();
    addMessage('assistant', randomInitialGreeting());
  });

  els.chatForm.addEventListener('submit', (event) => { event.preventDefault(); sendChat(els.chatInput.value); });
  els.voiceBtn.addEventListener('click', startVoiceInput);
  els.chatInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      els.chatForm.requestSubmit();
    }
  });
  els.chatInput.addEventListener('input', () => {
    els.chatInput.style.height = 'auto';
    els.chatInput.style.height = `${Math.min(els.chatInput.scrollHeight, 95)}px`;
  });

  els.settingsForm.addEventListener('submit', saveSettings);
  for (const name of Object.keys(OPACITY_FIELDS)) {
    document.querySelector(`#${name}Input`).addEventListener('input', previewVisualSettings);
  }
  document.querySelector('#chooseConversationDirectoryBtn').addEventListener('click', async () => {
    showSettingsFeedback();
    try {
      const directory = await api.chooseConversationDirectory();
      if (directory) els.conversationDirectoryInput.value = directory;
    } catch (error) {
      showSettingsFeedback(error.message || '暂时无法选择文件夹。', { error: true });
    }
  });
  document.querySelector('#apiKeyHelpBtn').addEventListener('click', async () => {
    showSettingsFeedback();
    try {
      await api.openApiKeys();
    } catch (error) {
      showSettingsFeedback(error.message || '暂时无法打开密钥页面。', { error: true });
    }
  });
  document.querySelector('#openConversationFolderBtn').addEventListener('click', async () => {
    showSettingsFeedback();
    try {
      await api.openConversationFolder();
    } catch (error) {
      showSettingsFeedback(error.message || '暂时无法打开记录文件夹。', { error: true });
    }
  });
  document.querySelector('#clearKeyBtn').addEventListener('click', async () => {
    showSettingsFeedback();
    try {
      await api.clearApiKey();
      settings.apiKeySet = false;
      els.apiKeyInput.value = '';
      els.apiKeyInput.placeholder = settings.providerId === 'gemini' ? '输入 Gemini API Key' : 'sk-…';
      if (settings.providerId === 'gemini') settings.configured = false;
      showSettingsFeedback('已清除保存的 API Key。');
    } catch (error) {
      showSettingsFeedback(error.message || '暂时无法清除 API Key。', { error: true });
    }
  });

  api.onOpenChat(openChat);
  api.onOpenSettings(openSettings);
  api.onOpenContextPreview(() => showContextToolbar({ clientX: 590, clientY: 420 }));
  api.onRequestWeather(() => {
    const addToChat = !FLOATING_BUBBLE_ENABLED;
    if (addToChat) openChat();
    return showWeather(true, addToChat);
  });
}

async function init() {
  els.speechBubble.hidden = !FLOATING_BUBBLE_ENABLED;
  document.querySelectorAll('[data-floating-bubble-setting]').forEach((element) => {
    element.hidden = !FLOATING_BUBBLE_ENABLED;
  });
  const selectContext = {
    panel: els.settingsPanel,
    scrollBoundary: document.querySelector('#settingsContent'),
    footer: document.querySelector('#settingsActions'),
  };
  settingsSelects = [
    window.customSelect.create({ ...selectContext, select: els.modelInput, options: modelConfig.getModelOptions('deepseek') }),
  ];
  wireEvents();
  api.onDesktopLayout?.(applyDesktopLayout);
  try {
    applySettings(await api.getSettings());
  } catch {
    // Keep local defaults so the character can still render.
  }
  try {
    applyDesktopLayout(await api.getDesktopLayout?.());
  } catch {
    // The standalone preview retains its local layout.
  }
  if (queryParams.get('pose') === 'happy') holdHappyPose(true);
  const greeting = randomInitialGreeting();
  addMessage('assistant', greeting);
  if (FLOATING_BUBBLE_ENABLED) {
    const speechGreeting = speechInitialGreetings[Math.floor(Math.random() * speechInitialGreetings.length)];
    setTimeout(() => {
      if (!chatBusy) showBubble(speechGreeting, { duration: 9000 });
    }, 700);
    setInterval(proactiveTick, COMPANION_GREETING_INTERVAL_MS);
  }
}

init();

function syncModelSettings() {
  els.modelInput.value = modelConfig.normalizeModelId(settings.modelId, settings.providerId);
  settingsSelects.forEach((control) => control.sync());
}

function closeSettingsSelects(restoreValues = false) {
  settingsSelects.forEach((control) => control.close());
  if (restoreValues) syncModelSettings();
}

function applyDesktopLayout(layout) {
  if (!layout || !Number.isFinite(layout.scale) || layout.scale <= 0 ||
      !layout.petStage || !layout.panel || !layout.greeting || !layout.visibleBounds) return;
  const fields = [layout.petStage.left, layout.petStage.top, layout.panel.left, layout.panel.top,
    layout.panel.width, layout.panel.height, layout.greeting.left, layout.greeting.top,
    layout.greeting.width, layout.visibleBounds.x, layout.visibleBounds.y,
    layout.visibleBounds.width, layout.visibleBounds.height];
  if (!fields.every(Number.isFinite) || layout.panel.width <= 0 || layout.panel.height <= 0 ||
      layout.visibleBounds.width <= 0 || layout.visibleBounds.height <= 0) return;
  closeSettingsSelects();
  hideContextToolbar();
  desktopLayout = layout;
  const style = document.documentElement.style;
  const pixels = {
    '--pet-stage-left': layout.petStage.left, '--pet-stage-top': layout.petStage.top,
    '--panel-left': layout.panel.left, '--panel-top': layout.panel.top,
    '--panel-width': layout.panel.width, '--panel-height': layout.panel.height,
    '--greeting-left': layout.greeting.left - layout.petStage.left,
    '--greeting-top': layout.greeting.top - layout.petStage.top,
    '--greeting-width': layout.greeting.width,
    '--greeting-max-height': Number.isFinite(layout.greeting.maxHeight) && layout.greeting.maxHeight > 0
      ? layout.greeting.maxHeight : 104,
  };
  for (const [property, value] of Object.entries(pixels)) style.setProperty(property, `${value}px`);
  style.setProperty('--pet-stage-right', 'auto');
  style.setProperty('--pet-stage-bottom', 'auto');
  style.setProperty('--greeting-right', 'auto');
  style.setProperty('--pet-scale', String(layout.scale));
  document.body.dataset.panelSide = layout.panelSide;
}
