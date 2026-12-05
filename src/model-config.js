(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.modelConfig = factory();
})(typeof window === 'object' ? window : globalThis, () => {
  const MODEL_OPTIONS = Object.freeze([
    Object.freeze({ id: 'deepseek-flash', label: 'DeepSeek V4.1 Flash', group: 'Flash 系列' }),
    Object.freeze({ id: 'deepseek-v4-pro', label: 'DeepSeek V4 Pro', group: 'Pro 系列' }),
  ]);
  const DEFAULT_MODEL = 'deepseek-flash';
  const DEFAULT_REASONING_EFFORT = 'max';
  const CHIBI_ENABLED = false;
  const GEMINI_MODEL_OPTIONS = Object.freeze([
    Object.freeze({ id: 'gemini-4-argon', label: 'Gemini 4 Argon', group: '旗舰推理' }),
    Object.freeze({ id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash', group: 'Flash 系列' }),
    Object.freeze({ id: 'gemini-3.1-pro-preview', label: 'Gemini 3.1 Pro Preview', group: 'Pro 系列' }),
    Object.freeze({ id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite', group: 'Flash-Lite 系列' }),
  ]);

  function normalizeProviderId(value) { return value === 'gemini' ? 'gemini' : 'deepseek'; }
  function getModelOptions(providerId) { return normalizeProviderId(providerId) === 'gemini' ? GEMINI_MODEL_OPTIONS : MODEL_OPTIONS; }
  function getDefaultModel(providerId) { return normalizeProviderId(providerId) === 'gemini' ? 'gemini-3.8-flash' : DEFAULT_MODEL; }

  function normalizeModelId(value, providerId = 'deepseek') {
    return getModelOptions(providerId).some(({ id }) => id === value) ? value : getDefaultModel(providerId);
  }

  function normalizeReasoningEffort() {
    return DEFAULT_REASONING_EFFORT;
  }

  function getVisiblePetForm(value) {
    return CHIBI_ENABLED && value === 'chibi' ? 'chibi' : 'original';
  }

  return Object.freeze({
    MODEL_OPTIONS, GEMINI_MODEL_OPTIONS, DEFAULT_MODEL, DEFAULT_REASONING_EFFORT, CHIBI_ENABLED, getVisiblePetForm,
    normalizeModelId, normalizeReasoningEffort, normalizeProviderId, getModelOptions, getDefaultModel,
  });
});
