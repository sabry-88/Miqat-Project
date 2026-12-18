/**
 * THE CLIENT ADDRESS, AND WHY THIS FILE REFUSES TO GUESS
 *
 * The application listens on loopback and something in front of it terminates the
 * connection, so `req.socket.remoteAddress` is the proxy and the real client is only
 * visible in a header. A header is also the one thing any client can write. The
 * previous derivation (`getClientIp` in server.js) took the first X-Forwarded-For
 * value, which means the address the application believed was the client was chosen
 * by the client: a limiter keyed on it can be dodged by editing the header, and a
 * block list keyed on it can be aimed at somebody else.
 *
 * So this module never guesses. It resolves an address only from a source that was
 * named explicitly in configuration, and when no source is configured it returns
 * `trusted: false` and no address at all. Callers that enforce something - blocking
 * today, the login limiter next - must treat an untrusted result as "do nothing",
 * never as "use it anyway".
 *
 * The two settings, both read from the environment (so they live in .env, which is
 * not in the repository):
 *
 *   MIQAT_CLIENT_ADDRESS_SOURCE = socket | xff
 *       socket : the address of the connection itself. Honest, and only useful when
 *                the application is reachable directly. Behind a proxy every request
 *                carries the proxy's address, so a per-address rule would apply to
 *                everybody at once.
 *       xff    : the address in X-Forwarded-For, counted from the right by
 *                MIQAT_TRUSTED_PROXY_HOPS. Only correct if the edge overwrites the
 *                header rather than appending to what the client sent.
 *
 *   MIQAT_TRUSTED_PROXY_HOPS = 1, 2, ...
 *       How many proxies sit in front. With one proxy the right-most value is the
 *       client; with two, the second from the right. The left-most value is never
 *       used, because that is the one a client can write.
 *
 * What is NOT decided here, and cannot be: whether the edge in front of a given
 * deployment overwrites that header. Until somebody answers that, `xff` must not be
 * configured for that deployment and enforcement stays off.
 */
'use strict';

const net = require('net');

const SOURCE_VAR = 'MIQAT_CLIENT_ADDRESS_SOURCE';
const HOPS_VAR = 'MIQAT_TRUSTED_PROXY_HOPS';

// Monitoring reads nothing and writes nothing; blocking it only blinds the operator.
const ENFORCEMENT_EXEMPT_PATHS = ['/api/health'];

function normalize(raw) {
  if (raw === null || raw === undefined) return null;
  let value = String(raw).trim();
  if (!value) return null;
  if (value.startsWith('[') && value.includes(']')) value = value.slice(1, value.indexOf(']'));
  // An IPv4 client seen through a dual-stack socket arrives as ::ffff:1.2.3.4, and the
  // same client must match one block row whichever way it arrived.
  if (/^::ffff:\d{1,3}(\.\d{1,3}){3}$/i.test(value)) value = value.slice(7);
  value = value.toLowerCase();
  const family = net.isIP(value);
  if (family === 0) return null;
  return { address: value, family: family === 6 ? 'v6' : 'v4' };
}

function readConfig(env) {
  const source = String((env || process.env)[SOURCE_VAR] || '').trim().toLowerCase();
  const hopsRaw = String((env || process.env)[HOPS_VAR] || '').trim();
  const hops = hopsRaw === '' ? null : Number(hopsRaw);
  return { source, hops, hopsRaw };
}

/**
 * Resolve the client address for one request.
 * Returns { address, trusted, source, hops, reason }.
 * `trusted` is the only thing an enforcing caller may branch on.
 */
function resolve(req, env) {
  const config = readConfig(env);

  if (!config.source) {
    return { address: null, trusted: false, source: null, hops: null, reason: 'NOT_CONFIGURED' };
  }
  if (config.source !== 'socket' && config.source !== 'xff') {
    return { address: null, trusted: false, source: config.source, hops: null, reason: 'SOURCE_UNKNOWN' };
  }

  if (config.source === 'socket') {
    const parsed = normalize(req && req.socket ? req.socket.remoteAddress : null);
    if (!parsed) return { address: null, trusted: false, source: 'socket', hops: null, reason: 'SOCKET_ADDRESS_MISSING' };
    return { address: parsed.address, family: parsed.family, trusted: true, source: 'socket', hops: null, reason: null };
  }

  // source === 'xff'
  if (!Number.isInteger(config.hops) || config.hops < 1) {
    return { address: null, trusted: false, source: 'xff', hops: null, reason: 'HOP_COUNT_INVALID' };
  }
  const header = req && req.headers ? req.headers['x-forwarded-for'] : null;
  if (!header) {
    return { address: null, trusted: false, source: 'xff', hops: config.hops, reason: 'HEADER_MISSING' };
  }
  const parts = String(header).split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length < config.hops) {
    return { address: null, trusted: false, source: 'xff', hops: config.hops, reason: 'HOP_COUNT_EXCEEDS_HEADER' };
  }
  const parsed = normalize(parts[parts.length - config.hops]);
  if (!parsed) {
    return { address: null, trusted: false, source: 'xff', hops: config.hops, reason: 'HEADER_NOT_AN_ADDRESS' };
  }
  return { address: parsed.address, family: parsed.family, trusted: true, source: 'xff', hops: config.hops, reason: null };
}

/**
 * What the configuration amounts to, for the screen and for a report. No address in it.
 */
function status(env) {
  const config = readConfig(env);
  if (!config.source) {
    return {
      configured: false, source: null, hops: null, reason: 'NOT_CONFIGURED',
      detail: 'No client-address source is configured, so enforcement refuses to act on any address.',
      detail_ar: 'مصدر عنوان العميل غير مُعدّ، فالتنفيذ يرفض أن يتصرف على أي عنوان.',
      detail_en: 'No client-address source is configured, so enforcement refuses to act on any address.'
    };
  }
  if (config.source === 'socket') {
    return {
      configured: true, source: 'socket', hops: null, reason: null,
      detail: 'The address of the connection itself is used. Correct only if the application is reachable directly; behind a proxy every request carries the proxy address.',
      detail_ar: 'يُستخدم عنوان الاتصال نفسه. صحيح فقط لو التطبيق بيتوصل بيه مباشرة؛ ورا وسيط كل الطلبات بتحمل عنوان الوسيط.',
      detail_en: 'The address of the connection itself is used. Correct only if the application is reachable directly; behind a proxy every request carries the proxy address.'
    };
  }
  if (config.source === 'xff') {
    if (!Number.isInteger(config.hops) || config.hops < 1) {
      return {
        configured: false, source: 'xff', hops: null, reason: 'HOP_COUNT_INVALID',
        detail: 'X-Forwarded-For was named as the source but the trusted hop count is missing or not a whole number above zero.',
        detail_ar: 'الهيدر اتسمى كمصدر، لكن عدد الوسطاء الموثوقين ناقص أو مش رقم صحيح أكبر من صفر.',
        detail_en: 'X-Forwarded-For was named as the source but the trusted hop count is missing or not a whole number above zero.'
      };
    }
    return {
      configured: true, source: 'xff', hops: config.hops, reason: null,
      detail: 'The address is read from X-Forwarded-For, counted ' + config.hops + ' hop(s) from the right. Correct only if the edge overwrites that header.',
      detail_ar: 'العنوان بيتقرا من X-Forwarded-For، محسوب ' + config.hops + ' من اليمين. صحيح فقط لو الحد الأمامي بيكتب الهيدر من عنده مش بيضيف على اللي العميل بعته.',
      detail_en: 'The address is read from X-Forwarded-For, counted ' + config.hops + ' hop(s) from the right. Correct only if the edge overwrites that header.'
    };
  }
  return {
    configured: false, source: config.source, hops: null, reason: 'SOURCE_UNKNOWN',
    detail: 'The configured source is not one this build knows (socket or xff).',
    detail_ar: 'المصدر المُعدّ مش واحد من اللي البناء ده يعرفه (socket أو xff).',
    detail_en: 'The configured source is not one this build knows (socket or xff).'
  };
}

module.exports = { resolve, status, normalize, ENFORCEMENT_EXEMPT_PATHS, SOURCE_VAR, HOPS_VAR };
