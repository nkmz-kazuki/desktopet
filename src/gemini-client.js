const { sanitizeFinalText } = require('./model-response');
const { sourceUrl } = require('./web-search');

const GEMINI_ENDPOINT = 'https://generativelanguage.googleapis.com/v1/interactions';

function parseGeminiAnswer(data, { needsSearch = false } = {}) {
  if (!data || data.status !== 'completed') throw new Error('这次 Gemini 回答没有完整生成，请再试一次。');
  const steps = Array.isArray(data.steps) ? data.steps : [];
  const sources = new Map();
  const addSource = (source) => {
    const url = sourceUrl(source?.url);
    if (!url) return;
    const title = typeof source.title === 'string' ? source.title.replace(/[\p{Cc}\p{Cf}]/gu, '').trim() : '';
    sources.set(url.href, { title: title || url.hostname, url: url.href });
  };
  const chunks = [];
  for (const step of steps) {
    if (step?.type === 'google_search_result') {
      if (step.is_error) throw new Error('Google 搜索暂时未能完成，请稍后重试。');
      for (const item of Array.isArray(step.result) ? step.result : []) addSource(item);
    }
    if (step?.type !== 'model_output') continue;
    for (const part of Array.isArray(step.content) ? step.content : []) {
      if (part?.type !== 'text' || typeof part.text !== 'string') continue;
      chunks.push(part.text);
      for (const annotation of Array.isArray(part.annotations) ? part.annotations : []) {
        if (annotation?.type === 'url_citation') addSource(annotation);
      }
    }
  }
  if (needsSearch && !sources.size) throw new Error('这次没有取得可核实的 Google 搜索资料，请换一种问法重试。');
  let text = sanitizeFinalText(chunks.join(''));
  if (!text) throw new Error('这次没有收到 Gemini 的有效答案，请再试一次。');
  if (sources.size) text += '\n\n参考来源：\n' + [...sources.values()].slice(0, 5)
    .map((source, index) => `${index + 1}. ${source.title}\n${source.url}`).join('\n');
  return text;
}

async function requestGemini({ apiKey, modelId, instructions, history, message, needsSearch, fetchImpl }) {
  if (typeof apiKey !== 'string' || !apiKey.trim() || /[\p{Cc}\p{Cf}]/u.test(apiKey)) throw new Error('请填写有效的 Gemini API Key。');
  const input = [...history, { role: 'user', content: message }].map(turn => ({
    type: turn.role === 'user' ? 'user_input' : 'model_output',
    content: [{ type: 'text', text: turn.content }],
  }));
  const baseBody = {
    model: modelId, input, system_instruction: instructions,
    generation_config: { thinking_level: 'high', thinking_summaries: 'none' },
    tools: [{ type: 'google_search' }], store: false, stream: false,
  };
  const steps = [];
  const seenTokens = new Set();
  let continuationToken;
  for (;;) {
    // Stateless resumption repeats the original prompt/config and only adds the opaque checkpoint token.
    const body = continuationToken === undefined ? baseBody : { ...baseBody, continuation_token: continuationToken };
    const response = await fetchImpl(GEMINI_ENDPOINT, {
      method: 'POST', redirect: 'error',
      headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      if (response.status === 400 || response.status === 401) throw new Error('Gemini API Key 或模型请求无效，请在设置中检查后重试。');
      if (response.status === 403) throw new Error('当前 Gemini API Key 没有此模型的访问权限，请检查地区、项目权限或更换模型。');
      if (response.status === 404) throw new Error('这个 Gemini 模型暂不可用，请在设置中选择其他模型。');
      if (response.status === 429) throw new Error('Gemini 当前配额不足或请求较多，请检查配额后重试。');
      throw new Error(`Gemini 暂时无法完成请求（${response.status}），请稍后重试。`);
    }
    let data;
    try { data = await response.json(); } catch { throw new Error('Gemini 返回的内容暂时无法读取，请稍后重试。'); }
    if (!data || !['completed', 'requires_continuation'].includes(data.status)) {
      throw new Error('这次 Gemini 回答没有完整生成，请再试一次。');
    }
    if (Array.isArray(data.steps)) steps.push(...data.steps);
    if (data.status === 'completed') return { text: parseGeminiAnswer({ ...data, steps }, { needsSearch }), model: data.model || modelId };
    const token = data.continuation_token;
    if (typeof token !== 'string' || !token.trim() || seenTokens.has(token)) {
      throw new Error('Gemini 续接信息异常，请再试一次。');
    }
    seenTokens.add(token);
    continuationToken = token;
  }
}

module.exports = { GEMINI_ENDPOINT, parseGeminiAnswer, requestGemini };
