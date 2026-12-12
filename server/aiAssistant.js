/**
 * AI ASSISTANT ADAPTER
 *
 * One small client for a Chat Completions shaped assistant. Everything about
 * where it points and who it authenticates as comes from the server's
 * environment: nothing is hard-coded, there is no default endpoint and no
 * fallback provider. The credential is read here and never leaves this module.
 *
 * The contract is deliberately narrow so a different provider is a config
 * change: POST JSON { model, messages, stream: false }, read
 * choices[0].message.content. Arabic passes through untouched. Any other shape
 * is an error with a code, never a guessed string.
 *
 * Gate: until the destination and the data scope are approved, the routes that
 * use this module accept only the synthetic fixtures below. No live platform
 * data is sent anywhere by this build.
 */
'use strict';

const DEFAULT_PATH = '/v1/chat/completions';
const DEFAULT_TIMEOUT_MS = 20000;
const DEFAULT_MAX_TOKENS = 800;

// Synthetic briefs. They describe a made-up situation and carry no Miqat row,
// number or name, so sending one leaves the platform without taking anything
// from it. The assistant card can only send one of these.
const FIXTURES = [
  {
    id: 'weekly_plan',
    label_ar: 'خطة أسبوعية لشركة سياحية افتراضية',
    label_en: 'Weekly plan for a fictional travel company',
    prompt_ar: 'شركة سياحية افتراضية تبيع رحلات عمرة. ميزانية الإعلانات ٣٠ ألف جنيه شهرياً، ومعدل التحويل من الطلبات إلى الحجز ١٢٪. اكتب خطة عمل أسبوعية لمشتري الإعلانات في خمس نقاط، واذكر ما تحتاجه من بيانات لتحسين الخطة.',
    prompt_en: 'A fictional travel company selling Umrah trips. Monthly ad budget is 30,000 EGP and the request-to-booking rate is 12%. Write a five-point weekly action plan for the media buyer and say which data you would need to improve it.'
  },
  {
    id: 'audience_split',
    label_ar: 'تقسيم الجماهير لحملة افتراضية',
    label_en: 'Audience split for a fictional campaign',
    prompt_ar: 'حملة افتراضية على قناتين: بحث ووسائل تواصل اجتماعي. اقترح تقسيم الميزانية بينهما، واشرح المعيار الذي استخدمته.',
    prompt_en: 'A fictional campaign across two channels: search and social. Suggest how to split the budget and explain the criterion you used.'
  }
];

function env(name, fallback) {
  const v = process.env[name];
  if (v === undefined || v === null) return fallback;
  const trimmed = String(v).trim();
  return trimmed === '' ? fallback : trimmed;
}

function config() {
  const baseUrl = env('MIQAT_AI_BASE_URL', null);
  const model = env('MIQAT_AI_MODEL', null);
  const credential = env('MIQAT_AI_API_KEY', null);
  const timeoutMs = Number(env('MIQAT_AI_TIMEOUT_MS', String(DEFAULT_TIMEOUT_MS)));
  const maxTokens = Number(env('MIQAT_AI_MAX_TOKENS', String(DEFAULT_MAX_TOKENS)));
  return {
    baseUrl,
    path: env('MIQAT_AI_PATH', DEFAULT_PATH),
    model,
    credential,
    authHeader: env('MIQAT_AI_AUTH_HEADER', 'Authorization'),
    authScheme: env('MIQAT_AI_AUTH_SCHEME', 'Bearer'),
    timeoutMs: Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : DEFAULT_TIMEOUT_MS,
    maxTokens: Number.isFinite(maxTokens) && maxTokens > 0 ? maxTokens : DEFAULT_MAX_TOKENS,
    healthPath: env('MIQAT_AI_HEALTH_PATH', null)
  };
}

function isConfigured() {
  const c = config();
  return Boolean(c.baseUrl && c.model && c.credential);
}

// What the browser is allowed to know: whether it is connected, which model is
// configured, and how it will be called. The credential and the full URL are
// not in here.
function publicStatus() {
  const c = config();
  let host = null;
  try { host = c.baseUrl ? new URL(c.baseUrl).host : null; } catch (_) { host = null; }
  return {
    configured: isConfigured(),
    model: c.model || null,
    host,
    path: c.path,
    timeout_ms: c.timeoutMs,
    max_tokens: c.maxTokens,
    health_check: Boolean(c.healthPath),
    stream: false
  };
}

function fixtures() {
  return FIXTURES.map((f) => ({ id: f.id, label_ar: f.label_ar, label_en: f.label_en }));
}

function fixturePrompt(id, lang) {
  const f = FIXTURES.find((x) => x.id === id);
  if (!f) return null;
  return String(lang || '').toLowerCase() === 'en' ? f.prompt_en : f.prompt_ar;
}

function aiError(code, message, status) {
  const err = new Error(message || code);
  err.code = code;
  err.status = status || 502;
  return err;
}

function authHeaderValue(c) {
  return c.authScheme ? c.authScheme + ' ' + c.credential : c.credential;
}

function buildRequest(c, messages) {
  const url = new URL(c.path.replace(/^\//, ''), c.baseUrl.endsWith('/') ? c.baseUrl : c.baseUrl + '/').toString();
  const headers = { 'content-type': 'application/json', accept: 'application/json' };
  headers[c.authHeader] = authHeaderValue(c);
  return {
    url,
    init: {
      method: 'POST',
      headers,
      body: JSON.stringify({ model: c.model, messages, stream: false, max_tokens: c.maxTokens })
    }
  };
}

// Reads the documented shape and nothing else. Anything unexpected is an error
// with a code so the caller can say what happened instead of printing a guess.
function parseResponse(payload) {
  if (!payload || typeof payload !== 'object') throw aiError('AI_BAD_SHAPE', 'The assistant returned no JSON object.');
  const choice = Array.isArray(payload.choices) ? payload.choices[0] : null;
  const message = choice && typeof choice === 'object' ? choice.message : null;
  const content = message && typeof message === 'object' ? message.content : null;
  if (typeof content !== 'string' || content.trim() === '') {
    throw aiError('AI_BAD_SHAPE', 'The assistant response did not carry choices[0].message.content.');
  }
  return { content, model: payload.model || null, finish_reason: choice.finish_reason || null };
}

/**
 * One call, with a hard timeout. `fetchImpl` exists so the timeout and the bad
 * shape can be exercised without any network.
 */
async function complete({ messages, fetchImpl } = {}) {
  const c = config();
  if (!isConfigured()) throw aiError('AI_NOT_CONFIGURED', 'The assistant is not connected.', 409);
  const list = Array.isArray(messages) ? messages.filter((m) => m && typeof m.content === 'string' && m.content.trim() !== '') : [];
  if (!list.length) throw aiError('AI_EMPTY_MESSAGES', 'No message was sent to the assistant.', 400);

  const doFetch = fetchImpl || (typeof fetch === 'function' ? fetch : null);
  if (!doFetch) throw aiError('AI_NO_TRANSPORT', 'This runtime has no fetch to call the assistant with.', 500);

  const { url, init } = buildRequest(c, list.map((m) => ({ role: m.role || 'user', content: m.content })));
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), c.timeoutMs) : null;
  let res;
  try {
    res = await doFetch(url, controller ? Object.assign({}, init, { signal: controller.signal }) : init);
  } catch (err) {
    if (err && (err.name === 'AbortError' || err.code === 'ABORT_ERR')) {
      throw aiError('AI_TIMEOUT', 'The assistant did not answer within ' + c.timeoutMs + ' ms.', 504);
    }
    throw aiError('AI_UNREACHABLE', 'The assistant could not be reached.', 502);
  } finally {
    if (timer) clearTimeout(timer);
  }

  if (!res || typeof res.status !== 'number') throw aiError('AI_BAD_RESPONSE', 'The assistant returned no HTTP response.');
  if (res.status < 200 || res.status >= 300) {
    throw aiError('AI_HTTP_' + res.status, 'The assistant answered with HTTP ' + res.status + '.', 502);
  }
  let payload;
  try {
    payload = await res.json();
  } catch (err) {
    throw aiError('AI_BAD_JSON', 'The assistant response was not JSON.');
  }
  return parseResponse(payload);
}

// The optional health route. A blank setting means there is nothing to check,
// and that is reported as skipped rather than as a failure.
async function checkHealth({ fetchImpl } = {}) {
  const c = config();
  if (!c.healthPath) return { skipped: true, ok: null };
  if (!isConfigured()) throw aiError('AI_NOT_CONFIGURED', 'The assistant is not connected.', 409);
  const doFetch = fetchImpl || (typeof fetch === 'function' ? fetch : null);
  if (!doFetch) throw aiError('AI_NO_TRANSPORT', 'This runtime has no fetch.', 500);
  const url = new URL(c.healthPath.replace(/^\//, ''), c.baseUrl.endsWith('/') ? c.baseUrl : c.baseUrl + '/').toString();
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), c.timeoutMs) : null;
  try {
    const res = await doFetch(url, controller ? { method: 'GET', signal: controller.signal } : { method: 'GET' });
    return { skipped: false, ok: res && res.status >= 200 && res.status < 300, status: res ? res.status : null };
  } catch (err) {
    return { skipped: false, ok: false, status: null };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

module.exports = {
  config, isConfigured, publicStatus, fixtures, fixturePrompt,
  buildRequest, parseResponse, complete, checkHealth,
  DEFAULT_PATH, DEFAULT_TIMEOUT_MS, DEFAULT_MAX_TOKENS
};
