/**
 * MIQAT JOURNEYHUB — PRODUCTION API & WEB SERVER
 * 
 * Serves:
 * 1. Semantic Static Web Assets for Miqat UI-UX
 * 2. RESTful APIs for Programs, Authentication, and Customer Request Persistence
 * 3. WhatsApp Integration Dispatch Engine
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const { loadEnv } = require('./env');
loadEnv();
const db = require('./db');
const opsRepo = require('./repos/opsRepo');
const slaRepo = require('./repos/slaRepo');
const workforceRepo = require('./repos/workforceRepo');
const whatsapp = require('./whatsapp');
const mockPaymentService = require('./mockPaymentService');
const companyPortal = require('./companyPortal');
// The standard sets are rows a reviewer can read and edit, so they exist in every
// database rather than only in a seeded one. Creating them changes no account: a
// set is a list, and it is applied to a person by the Super Admin.
try { require('./permissionsRepo').ensureStandardSets(); } catch (err) { console.log('[permissions] standard sets: ' + err.message); }
const clientPortal = require('./clientPortal');
const salesPortal = require('./salesPortal');
const clientAddress = require('./clientAddress');
const ipBlocksRepo = require('./repos/ipBlocksRepo');
const uploadStore = require('./uploadStore');
const accountsPortal = require('./accountsPortal');
const uiVisibilityRepo = require('./uiVisibilityRepo');
const reportsRepo = require('./reportsRepo');

// --- Rate Limiting Store (In-memory sliding window) ---
const rateLimitBuckets = new Map();
const { OPEN_APPLICATION_STATUSES } = require('./applicationStatuses');

function getClientIp(req) {
  const xff = req && req.headers ? req.headers['x-forwarded-for'] : null;
  if (xff) return String(xff).split(',')[0].trim();
  return (req && req.socket && req.socket.remoteAddress) || '127.0.0.1';
}

function checkRateLimit(key, maxAttempts = 10, windowMs = 15 * 60 * 1000) {
  const now = Date.now();
  const entry = rateLimitBuckets.get(key);
  if (!entry || now > entry.resetAt) {
    return { allowed: true, remaining: maxAttempts, retryAfterSec: 0 };
  }
  if (entry.count >= maxAttempts) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000))
    };
  }
  return { allowed: true, remaining: maxAttempts - entry.count, retryAfterSec: 0 };
}

function recordRateLimitHit(key, windowMs = 15 * 60 * 1000) {
  const now = Date.now();
  const entry = rateLimitBuckets.get(key);
  if (!entry || now > entry.resetAt) {
    rateLimitBuckets.set(key, { count: 1, resetAt: now + windowMs });
  } else {
    entry.count += 1;
  }
}

function clearRateLimit(key) {
  rateLimitBuckets.delete(key);
}

const PORT = process.env.PORT || 3000;
const ROOT_DIR = path.resolve(__dirname, '..', 'Miqat UI-UX');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.pdf': 'application/pdf'
};

/**
 * Utility: Parse JSON Request Body
 */
/**
 * Security signals for the company risk rating.
 *
 * Sabry defined the rating as a security rating built from three observed
 * signals: denied access attempts, suspected injection against the database or
 * against JavaScript, and unusually high request volume in a short window. This
 * watches the query string and the JSON bodies that arrive, and records what it
 * sees. It never blocks a request: blocking rules are a separate decision.
 */
const SQL_INJECTION = /(\bunion\s+select\b|\bdrop\s+table\b|\binsert\s+into\b|\bdelete\s+from\b|\bor\s+1\s*=\s*1\b|'\s*or\s*'1'\s*=\s*'1)/i;
const JS_INJECTION = /(<\s*script\b|javascript\s*:|onerror\s*=|onload\s*=|\bdocument\.cookie\b)/i;

function inspectForInjection(text, req, pathLabel) {
  if (!text) return;
  let sample = String(text).slice(0, 4000);
  // The query string arrives percent-encoded, so an encoded quote or space would
  // never match the patterns below. Decode once, and keep the raw text if the
  // decoding fails.
  try { sample = decodeURIComponent(sample); } catch (_) {}
  const userId = (req.miqatUser && req.miqatUser.id) || null;
  const ip = req.socket && req.socket.remoteAddress ? req.socket.remoteAddress : null;
  // A signal is attributed to a company when the caller belongs to one, or when
  // the request names one; otherwise it is platform-wide only.
  let companyId = (req.miqatUser && req.miqatUser.company_id) || null;
  if (!companyId) {
    const m = /[?&]company_?id=([^&]+)/i.exec(String(req.url || ''));
    if (m) { try { companyId = decodeURIComponent(m[1]); } catch (_) { companyId = m[1]; } }
  }
  if (SQL_INJECTION.test(sample)) {
    db.recordSecuritySignal({ kind: 'injection_db', companyId, userId, path: pathLabel, method: req.method, detail: sample.slice(0, 200), ip });
  }
  if (JS_INJECTION.test(sample)) {
    db.recordSecuritySignal({ kind: 'injection_js', companyId, userId, path: pathLabel, method: req.method, detail: sample.slice(0, 200), ip });
  }
}

// Request volume per caller, per minute. Above the threshold one volume_spike
// row is written for that caller for that minute, so a burst cannot flood the
// table with one row per request.
const VOLUME_WINDOW_MS = 60 * 1000;
const VOLUME_THRESHOLD = 120;
const volumeBuckets = new Map();

function watchVolume(req, pathLabel) {
  const key = ((req.miqatUser && req.miqatUser.id) || (req.socket && req.socket.remoteAddress) || 'unknown');
  const now = Date.now();
  const bucket = volumeBuckets.get(key);
  if (!bucket || now - bucket.startedAt > VOLUME_WINDOW_MS) {
    volumeBuckets.set(key, { startedAt: now, count: 1, flagged: false });
    return;
  }
  bucket.count += 1;
  if (bucket.count > VOLUME_THRESHOLD && !bucket.flagged) {
    bucket.flagged = true;
    db.recordSecuritySignal({
      kind: 'volume_spike',
      companyId: (req.miqatUser && req.miqatUser.company_id) || null,
      userId: (req.miqatUser && req.miqatUser.id) || null,
      path: pathLabel,
      method: req.method,
      detail: bucket.count + ' requests in under a minute',
      ip: req.socket && req.socket.remoteAddress ? req.socket.remoteAddress : null
    });
  }
}

function parseJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 2 * 1024 * 1024) { // 2MB limit
        reject(new Error('Payload Too Large'));
      }
    });
    req.on('end', () => {
      if (!body) return resolve({});
      try { inspectForInjection(body, req, req.url); } catch (_) {}
      try {
        resolve(JSON.parse(body));
      } catch (err) {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', err => reject(err));
  });
}

/**
 * A JSON body big enough to carry one uploaded document as a data: URL.
 * parseJsonBody stops at 2 MB, which a 10 MB document overruns.
 */
function readUploadBody(req, maxBytes = 16 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let body = '';
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > maxBytes) {
        const err = new Error('Payload Too Large');
        err.status = 413;
        err.code = 'FILE_TOO_LARGE';
        reject(err);
        req.destroy();
        return;
      }
      body += chunk;
    });
    req.on('end', () => {
      if (!body) return resolve({});
      try { resolve(JSON.parse(body)); }
      catch (err) { const e = new Error('Invalid JSON payload'); e.status = 400; e.code = 'INVALID_JSON'; reject(e); }
    });
    req.on('error', reject);
  });
}

/** Send a stored document's bytes. Never cached, never indexed. */
function sendDocumentBytes(res, file) {
  const name = String((file.row && file.row.file_path) || 'document').split('/').pop();
  res.writeHead(200, {
    'Content-Type': file.mime_type,
    'Content-Length': file.buffer.length,
    'Content-Disposition': 'inline; filename="' + name.replace(/[^a-zA-Z0-9._-]/g, '_') + '"',
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(file.buffer);
}

/**
 * Allowed CORS Origins for Local Frontend & Development
 */
const ALLOWED_ORIGINS = new Set([
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:4173',
  'http://127.0.0.1:4173'
]);

function getCorsHeaders(req) {
  const origin = req && req.headers ? req.headers['origin'] : null;
  const isAllowed = origin && (
    ALLOWED_ORIGINS.has(origin) ||
    /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
  );

  const headers = {
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization'
  };

  if (isAllowed) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Credentials'] = 'true';
  } else {
    headers['Access-Control-Allow-Origin'] = origin || '*';
  }

  return headers;
}

/**
 * Utility: Send JSON response
 */
function sendJson(res, statusCode, data, headers = {}) {
  const cors = getCorsHeaders(res.req);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    ...cors,
    ...headers
  });
  res.end(JSON.stringify(data));
}

function extractSessionToken(req) {
  let token = null;

  const authHeader = req.headers['authorization'];
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.substring(7).trim();
  }

  if (!token && req.headers.cookie) {
    const cookies = req.headers.cookie.split(';');
    for (const c of cookies) {
      const idx = c.indexOf('=');
      if (idx > 0) {
        const k = c.slice(0, idx).trim();
        const v = c.slice(idx + 1).trim();
        if (k === 'miqat_session') {
          token = decodeURIComponent(v);
          break;
        }
      }
    }
  }

  return token || null;
}

/**
 * Utility: Extract Session Token from Cookie or Header and validate active user
 */
function getSessionUser(req) {
  const token = extractSessionToken(req);
  if (!token) return null;
  return db.getUserBySessionToken(token);
}

// Both administrator tiers are administrators. The Super Admin is the higher of
// the two and is decided route by route (the session ends and the account
// approvals), never by this predicate.
function isAdministrator(user) {
  return Boolean(user) && (user.role === 'admin' || user.role === 'super_admin');
}

/**
 * The capabilities this session holds, for the screen to draw only the controls it
 * may use. The server still decides every action: this is the courtesy, not the
 * permission, and a page that showed a control anyway would be refused on press.
 */
function capabilitiesFor(user) {
  const vis = require('./uiVisibilityRepo');
  if (!user) return [];
  if (user.role === 'super_admin') return Object.keys(vis.CAPABILITIES);
  return require('./permissionsRepo').listGrants(user.id)
    .map((g) => g.capability)
    .filter((c) => vis.CAPABILITIES[c] && !vis.SUPER_ADMIN_ONLY_CAPABILITIES.has(c));
}

function buildSafeUserPayload(user) {
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    name_en: user.name_en || null,
    phone: user.phone,
    email: user.email,
    governorate: user.governorate,
    role: user.role,
    permissions: Array.isArray(user.permissions) ? user.permissions : [],
    company_id: user.company_id || null,
    company_name: user.company_name || (user.role === 'company' ? user.name : null),
    company_name_en: user.company_name_en || null,
    responsible_person: user.responsible_person || null,
    license_number: user.license_number || null,
    address: user.address || null,
    whatsapp: user.whatsapp || null,
    partnership_level: user.partnership_level || null,
    contract_status: user.contract_status || null,
    contract_ref: user.contract_ref || null,
    status: user.status || 'active',
    // The explicit creation grant travels with the session so a screen can draw
    // the control it is allowed to use, and the server still decides.
    can_create_accounts: user.can_create_accounts === true,
    capabilities: capabilitiesFor(user),
    application_status: user.application_status || null,
    application_submitted_at: user.application_submitted_at || null,
    application_notes: user.application_notes || null,
    last_login_at: user.last_login_at || null,
    created_at: user.created_at
  };
}

/**
 * Authoritative Post-Login Destination Resolution
 * Determines authorized target page based on role and application/contract status.
 */
function resolveUserDestination(user) {
  if (!user || !user.role) {
    return { valid: false, target: null, error: 'INVALID_ROLE' };
  }

  // 1. Customer
  if (user.role === 'customer') {
    return { valid: true, target: 'programs.html' };
  }

  // 2. Company - Active vs Pending
  if (user.role === 'company' || user.role === 'partner_company') {
    if (user.contract_status === 'active' || user.application_status === 'approved') {
      return { valid: true, target: 'company-dashboard.html' };
    }
    if (user.application_status === 'pending_review' || user.contract_status === 'pending') {
      return { valid: true, target: 'new-company-overview.html' };
    }
    return { valid: true, target: 'company-dashboard.html' };
  }

  // 3. New Company Applicant
  if (user.role === 'new_company') {
    return { valid: true, target: 'new-company-overview.html' };
  }

  // 4. Accounts Employee
  if (user.role === 'accounts_employee' || user.role === 'accountant') {
    return { valid: true, target: 'accounts-dashboard.html' };
  }

  // 4b. Sales & Call Center Employee
  if (user.role === 'sales_employee' || user.role === 'sales_agent') {
    return { valid: true, target: 'sales-dashboard.html' };
  }

  // 5. Admin
  if (user.role === 'admin' || user.role === 'super_admin') {
    return { valid: true, target: 'admin-control-center.html' };
  }

  // Unknown role
  return { valid: false, target: null, error: 'UNAUTHORIZED_ROLE' };
}

/**
 * Main HTTP Handler
 */
async function handleRequest(req, res) {
  // CORS Preflight
  if (req.method === 'OPTIONS') {
    const cors = getCorsHeaders(req);
    res.writeHead(204, {
      ...cors,
      'Access-Control-Max-Age': '86400'
    });
    res.end();
    return;
  }

  const urlObj = new URL(req.url, `http://${req.headers.host || '127.0.0.1'}`);
  try {
    watchVolume(req, urlObj.pathname);
    if (urlObj.search) inspectForInjection(urlObj.search, req, urlObj.pathname);
  } catch (_) {}
  const pathname = urlObj.pathname;
  const searchParams = urlObj.searchParams;

  // Address enforcement, and the rule that keeps it honest: act only on an address the
  // resolver can vouch for. server/clientAddress.js produces an address only when a
  // source was named explicitly in configuration; with nothing configured it returns
  // trusted: false, and this block then does nothing at all rather than blocking on a
  // header any client can write. A block list keyed on a forged address can be aimed at
  // a third party, which is worse than having no block list.
  try {
    const resolved = clientAddress.resolve(req);
    if (resolved.trusted && clientAddress.ENFORCEMENT_EXEMPT_PATHS.indexOf(pathname) === -1) {
      const block = ipBlocksRepo.activeBlockFor(resolved.address);
      if (block) {
        return sendJson(res, 403, {
          success: false,
          error: 'IP_BLOCKED',
          message: 'This address is not served.'
        });
      }
    }
  } catch (err) {
    // A resolver or lookup that fails must never turn into a block: the request
    // continues, exactly as it would have before this feature existed.
    console.log('[ip-block] enforcement skipped: ' + err.message);
  }

  // Uploaded URLs keep their existing shape, but never fall through to release assets.
  let uploadPath;
  try { uploadPath = path.posix.normalize(decodeURIComponent(pathname)); }
  catch (_) { return sendJson(res, 400, { success: false, error: 'INVALID_PATH' }); }
  if (uploadPath === uploadStore.PREFIX || uploadPath.startsWith(uploadStore.PREFIX + '/')) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return sendJson(res, 405, { success: false, error: 'METHOD_NOT_ALLOWED' }, { Allow: 'GET, HEAD' });
    }
    const parts = uploadPath.slice(uploadStore.PREFIX.length + 1).split('/');
    const contract = parts.length === 2 && parts[0] === 'contracts';
    const name = parts[contract ? 1 : 0];
    if (!name || (!contract && parts.length !== 1)) return sendJson(res, 404, { success: false, error: 'UPLOAD_NOT_FOUND' });
    if (contract) {
      const user = getSessionUser(req);
      if (!user) return sendJson(res, 401, { success: false, error: 'AUTH_REQUIRED' });
      if (!isAdministrator(user) || (user.status || 'active') !== 'active') {
        // Match the existing customer contract reader's booking ownership check.
        const ref = uploadStore.PREFIX + '/contracts/' + name;
        const own = user.role === 'customer' && user.person_id && (user.status || 'active') === 'active' &&
          db.db.prepare(`SELECT 1 FROM contracts c JOIN bookings b ON b.id = c.booking_id
                         WHERE b.person_id = ? AND (c.document_path IN (?, ?) OR EXISTS (
                           SELECT 1 FROM contract_versions v WHERE v.contract_id = c.id AND v.document_path IN (?, ?))) LIMIT 1`)
            .get(user.person_id, ref, '.' + ref, ref, '.' + ref);
        if (!own) return sendJson(res, 404, { success: false, error: 'UPLOAD_NOT_FOUND' });
      }
    }
    try {
      const file = uploadStore.read(contract ? 'contract' : 'image', name);
      res.writeHead(200, {
        'Content-Type': file.type,
        'Content-Length': file.bytes.length,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': contract ? 'private, no-store' : 'public, max-age=3600',
        ...(contract ? { 'Content-Disposition': 'attachment' } : {})
      });
      return res.end(req.method === 'HEAD' ? undefined : file.bytes);
    } catch (err) {
      return sendJson(res, err.status || 503, { success: false, error: err.status ? err.code : 'UPLOAD_STORAGE_UNAVAILABLE' });
    }
  }

  // ==================== REST APIS ====================

  // A page hidden for an employee is unreachable, not merely undrawn: the data
  // routes that exist only for that page refuse their token too. The refusal is
  // 403 with code PAGE_HIDDEN and no data, the same shape as any other forbidden
  // call, so a client cannot mistake it for an empty result.
  if (pathname.indexOf('/api/') === 0 && pathname !== '/api/health') {
    const visitor = getSessionUser(req);
    if (visitor && uiVisibilityRepo.isDenied(visitor.id, pathname)) {
      return sendJson(res, 403, {
        success: false,
        error: 'PAGE_HIDDEN',
        message: 'This page is hidden for this account.'
      });
    }
  }

  // 1. GET /api/health
  if (pathname === '/api/health' && req.method === 'GET') {
    // An unauthenticated endpoint says only that the service is up. The WhatsApp
    // receiver's number used to be printed here; nothing read it, and a public
    // health check is the wrong place to hand out a phone number.
    return sendJson(res, 200, {
      status: 'ok',
      service: 'Miqat JourneyHub Platform API',
      timestamp: new Date().toISOString()
    });
  }

  // 2. GET /api/config/whatsapp
  if (pathname === '/api/config/whatsapp' && req.method === 'GET') {
    const apiStatus = whatsapp.getOfficialApiStatus();
    return sendJson(res, 200, {
      receiverPhoneLocal: whatsapp.WHATSAPP_RECEIVER_PHONE_LOCAL,
      receiverPhoneIntl: whatsapp.WHATSAPP_RECEIVER_PHONE_INTL,
      cloudApiStatus: apiStatus
    });
  }

  // 3. GET /api/programs
  if (pathname === '/api/programs' && req.method === 'GET') {
    const category = searchParams.get('category') || undefined;
    const tripType = searchParams.get('tripType') || undefined;
    const programs = db.getAllPrograms({ category, tripType });
    return sendJson(res, 200, {
      success: true,
      count: programs.length,
      data: programs
    });
  }

  // 4. GET /api/programs/:id
  if (pathname.startsWith('/api/programs/') && req.method === 'GET') {
    const programId = pathname.replace('/api/programs/', '').trim();
    const program = db.getProgramById(programId);
    if (!program) {
      return sendJson(res, 404, { success: false, error: 'Program not found' });
    }
    return sendJson(res, 200, { success: true, data: program });
  }

  // 5. POST /api/auth/login
  if (pathname === '/api/auth/login' && req.method === 'POST') {
    try {
      const { identifier, password } = await parseJsonBody(req);
      if (!identifier || !password) {
        return sendJson(res, 400, { success: false, error: 'Identifier and password are required' });
      }

      const ip = getClientIp(req);
      const ua = req.headers['user-agent'] || '';
      const cleanIdentifier = String(identifier).trim();
      const rateKey = `login:${ip}:${db.normalizePhone(cleanIdentifier) || cleanIdentifier.toLowerCase()}`;
      const rl = checkRateLimit(rateKey, 10, 15 * 60 * 1000);
      if (!rl.allowed) {
        db.recordAuditLog({
          action: 'LOGIN_RATE_LIMITED',
          status: 'blocked',
          ipAddress: ip,
          userAgent: ua,
          details: { identifier: cleanIdentifier }
        });
        return sendJson(res, 429, {
          success: false,
          error: 'RATE_LIMITED',
          message: 'Too many failed login attempts. Please wait before trying again.',
          retryAfterSec: rl.retryAfterSec
        }, { 'Retry-After': String(rl.retryAfterSec) });
      }

      const userRow = db.getUserByPhoneOrEmail(cleanIdentifier);
      if (!userRow) {
        recordRateLimitHit(rateKey);
        db.recordAuditLog({
          action: 'LOGIN_FAILED',
          status: 'failed',
          ipAddress: ip,
          userAgent: ua,
          details: { reason: 'USER_NOT_FOUND' }
        });
        return sendJson(res, 401, { success: false, error: 'Invalid credentials' });
      }

      const isMatch = db.verifyPassword(password, userRow.password_salt, userRow.password_hash);
      if (!isMatch) {
        recordRateLimitHit(rateKey);
        db.recordAuditLog({
          actorUserId: userRow.id,
          actorRole: userRow.role,
          targetUserId: userRow.id,
          action: 'LOGIN_FAILED',
          status: 'failed',
          ipAddress: ip,
          userAgent: ua,
          details: { reason: 'INVALID_PASSWORD' }
        });
        return sendJson(res, 401, { success: false, error: 'Invalid credentials' });
      }

      const userStatus = (userRow.status || 'active').toLowerCase();
      // An account waiting for approval is not usable yet: that is what pending
      // means, and a queue whose rows can sign in anyway decides nothing. The one
      // exception is a company applicant, whose own application page is the reason
      // the login exists before anyone decides. Do not "fix" this by blocking that
      // login too: it would take away the applicant's only view of their own
      // application while it waits.
      if (userStatus === 'suspended' || userStatus === 'disabled' || userStatus === 'blocked' || userStatus === 'rejected') {
        db.recordAuditLog({
          actorUserId: userRow.id,
          actorRole: userRow.role,
          targetUserId: userRow.id,
          action: 'LOGIN_BLOCKED_SUSPENDED',
          status: 'blocked',
          ipAddress: ip,
          userAgent: ua,
          details: { accountStatus: userStatus }
        });
        return sendJson(res, 403, {
          success: false,
          error: 'ACCOUNT_SUSPENDED',
          message: 'This account is suspended or inactive. Contact Miqat administration.'
        });
      }
      if (userStatus === 'pending_review' && userRow.role !== 'new_company') {
        db.recordAuditLog({
          actorUserId: userRow.id,
          actorRole: userRow.role,
          targetUserId: userRow.id,
          action: 'LOGIN_BLOCKED_PENDING_APPROVAL',
          status: 'blocked',
          ipAddress: ip,
          userAgent: ua,
          details: { accountStatus: userStatus }
        });
        return sendJson(res, 403, {
          success: false,
          error: 'ACCOUNT_PENDING_APPROVAL',
          message: 'الحساب بانتظار اعتماد مدير النظام الأعلى ولم يُفعّل بعد.'
        });
      }

      const user = db.getUserById(userRow.id);
      const destination = resolveUserDestination(user);
      if (!destination.valid) {
        return sendJson(res, 403, {
          success: false,
          error: destination.error || 'UNAUTHORIZED_ROLE',
          message: 'Account role is not authorized to access platform workspaces'
        });
      }

      clearRateLimit(rateKey);
      const { token } = db.createSession(user.id, { ipAddress: ip, userAgent: ua });
      const freshUser = db.getUserById(user.id);
      const safeUser = buildSafeUserPayload(freshUser);

      db.recordAuditLog({
        actorUserId: user.id,
        actorRole: user.role,
        targetUserId: user.id,
        action: 'LOGIN_SUCCESS',
        status: 'success',
        ipAddress: ip,
        userAgent: ua
      });

      const cookieHeader = `miqat_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000`;
      return sendJson(res, 200, {
        success: true,
        user: safeUser,
        token,
        redirect_url: destination.target
      }, { 'Set-Cookie': cookieHeader });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err.message });
    }
  }

  // 5b. POST /api/auth/register (Public Customer Registration — strictly role='customer')
  if (pathname === '/api/auth/register' && req.method === 'POST') {
    try {
      const ip = getClientIp(req);
      const ua = req.headers['user-agent'] || '';
      const rl = checkRateLimit(`reg:${ip}`, 15, 15 * 60 * 1000);
      if (!rl.allowed) {
        return sendJson(res, 429, { success: false, error: 'RATE_LIMITED', retryAfterSec: rl.retryAfterSec });
      }
      recordRateLimitHit(`reg:${ip}`);

      const body = await parseJsonBody(req);
      const name = String(body.name || '').trim();
      const phone = db.normalizePhone(body.phone || '');
      const governorate = String(body.governorate || '').trim();
      const email = body.email ? String(body.email).trim() : null;
      const password = String(body.password || '');

      if (name.length < 2) {
        return sendJson(res, 400, { success: false, error: 'NAME_INVALID', message: 'Valid full name is required.' });
      }
      if (!/^01[0125][0-9]{8}$/.test(phone) && !/^\+?[0-9]{8,15}$/.test(phone)) {
        return sendJson(res, 400, { success: false, error: 'PHONE_INVALID', message: 'Valid phone number is required.' });
      }
      if (!governorate) {
        return sendJson(res, 400, { success: false, error: 'GOVERNORATE_REQUIRED', message: 'Governorate is required.' });
      }
      if (email && !/^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/.test(email)) {
        return sendJson(res, 400, { success: false, error: 'EMAIL_INVALID', message: 'Invalid email address.' });
      }
      const policy = db.validatePasswordPolicy(password);
      if (!policy.valid) {
        return sendJson(res, 400, { success: false, error: policy.error, message: 'Password does not meet security policy.' });
      }

      const createdUser = db.createCustomerAccount({ name, phone, email, governorate, password });
      const { token } = db.createSession(createdUser.id, { ipAddress: ip, userAgent: ua });
      const safeUser = buildSafeUserPayload(createdUser);

      db.recordAuditLog({
        actorUserId: createdUser.id,
        actorRole: 'customer',
        targetUserId: createdUser.id,
        action: 'CUSTOMER_REGISTERED',
        status: 'success',
        ipAddress: ip,
        userAgent: ua
      });

      const cookieHeader = `miqat_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000`;
      return sendJson(res, 201, {
        success: true,
        user: safeUser,
        token,
        redirect_url: 'programs.html'
      }, { 'Set-Cookie': cookieHeader });
    } catch (err) {
      if (err.code === 'PHONE_EXISTS' || err.code === 'EMAIL_EXISTS') {
        return sendJson(res, 409, { success: false, error: err.code, message: 'Phone or email already registered.' });
      }
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  // 5c. POST /api/auth/register-company (Public Tourism Company Application — strictly role='new_company', pending_review)
  if (pathname === '/api/auth/register-company' && req.method === 'POST') {
    try {
      const ip = getClientIp(req);
      const ua = req.headers['user-agent'] || '';
      const rl = checkRateLimit(`regcomp:${ip}`, 10, 15 * 60 * 1000);
      if (!rl.allowed) {
        return sendJson(res, 429, { success: false, error: 'RATE_LIMITED', retryAfterSec: rl.retryAfterSec });
      }
      recordRateLimitHit(`regcomp:${ip}`);

      const body = await parseJsonBody(req);
      const companyName = String(body.companyName || '').trim();
      const responsiblePerson = String(body.responsiblePerson || '').trim();
      const phone = db.normalizePhone(body.phone || '');
      const governorate = String(body.governorate || '').trim();
      const licenseNumber = body.licenseNumber ? String(body.licenseNumber).trim() : null;
      const email = body.email ? String(body.email).trim() : null;
      const notes = body.notes ? String(body.notes).trim() : null;
      const password = String(body.password || '');

      if (companyName.length < 2) {
        return sendJson(res, 400, { success: false, error: 'COMPANY_NAME_INVALID' });
      }
      if (responsiblePerson.length < 2) {
        return sendJson(res, 400, { success: false, error: 'RESPONSIBLE_PERSON_INVALID' });
      }
      if (!phone || phone.length < 7) {
        return sendJson(res, 400, { success: false, error: 'PHONE_INVALID' });
      }
      if (!governorate) {
        return sendJson(res, 400, { success: false, error: 'GOVERNORATE_REQUIRED' });
      }
      if (email && !/^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/.test(email)) {
        return sendJson(res, 400, { success: false, error: 'EMAIL_INVALID' });
      }
      const policy = db.validatePasswordPolicy(password);
      if (!policy.valid) {
        return sendJson(res, 400, { success: false, error: policy.error });
      }

      const createdUser = db.createNewCompanyAccount({
        companyName,
        responsiblePerson,
        phone,
        governorate,
        licenseNumber,
        email,
        notes,
        password
      });
      const { token } = db.createSession(createdUser.id, { ipAddress: ip, userAgent: ua });
      const safeUser = buildSafeUserPayload(createdUser);

      db.recordAuditLog({
        actorUserId: createdUser.id,
        actorRole: 'new_company',
        targetUserId: createdUser.id,
        action: 'COMPANY_APPLICATION_SUBMITTED',
        status: 'success',
        ipAddress: ip,
        userAgent: ua
      });

      const cookieHeader = `miqat_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000`;
      return sendJson(res, 201, {
        success: true,
        user: safeUser,
        token,
        redirect_url: 'new-company-overview.html'
      }, { 'Set-Cookie': cookieHeader });
    } catch (err) {
      if (err.code === 'PHONE_EXISTS' || err.code === 'EMAIL_EXISTS') {
        return sendJson(res, 409, { success: false, error: err.code, message: 'Phone or email already registered.' });
      }
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  // 5d. POST /api/auth/change-password (Authenticated User Password Change)
  if (pathname === '/api/auth/change-password' && req.method === 'POST') {
    try {
      const user = getSessionUser(req);
      if (!user) {
        return sendJson(res, 401, { success: false, error: 'AUTH_REQUIRED' });
      }
      const body = await parseJsonBody(req);
      const currentPassword = String(body.currentPassword || '');
      const newPassword = String(body.newPassword || '');
      if (!currentPassword || !newPassword) {
        return sendJson(res, 400, { success: false, error: 'PASSWORDS_REQUIRED' });
      }
      const token = extractSessionToken(req);
      db.changeUserPassword(user.id, currentPassword, newPassword, token);
      return sendJson(res, 200, { success: true, message: 'Password updated successfully.' });
    } catch (err) {
      if (err.code === 'INVALID_CURRENT_PASSWORD') {
        return sendJson(res, 401, { success: false, error: err.code });
      }
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  // 5e. POST /api/auth/forgot-password (Password Reset Request)
  if (pathname === '/api/auth/forgot-password' && req.method === 'POST') {
    try {
      const ip = getClientIp(req);
      const rl = checkRateLimit(`forgot:${ip}`, 5, 15 * 60 * 1000);
      if (!rl.allowed) {
        return sendJson(res, 429, { success: false, error: 'RATE_LIMITED', retryAfterSec: rl.retryAfterSec });
      }
      recordRateLimitHit(`forgot:${ip}`);

      const body = await parseJsonBody(req);
      const identifier = String(body.identifier || '').trim();
      if (!identifier) {
        return sendJson(res, 400, { success: false, error: 'IDENTIFIER_REQUIRED' });
      }
      db.createPasswordResetRequest(identifier);
      const smsEmailConfigured = Boolean(process.env.SMTP_HOST || process.env.SMS_API_KEY);
      return sendJson(res, 200, {
        success: true,
        smsEmailConfigured,
        message: smsEmailConfigured
          ? 'If an account matches, recovery instructions were dispatched.'
          : 'Password reset token recorded. External SMS/Email provider is not configured; contact administrator for reset assistance.'
      });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  // 5f. POST /api/auth/reset-password (Complete Password Reset with Token)
  if (pathname === '/api/auth/reset-password' && req.method === 'POST') {
    try {
      const body = await parseJsonBody(req);
      db.resetPasswordWithToken(body.token, body.newPassword);
      return sendJson(res, 200, { success: true, message: 'Password has been reset successfully.' });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  // 6. GET /api/auth/me
  if (pathname === '/api/auth/me' && req.method === 'GET') {
    const user = getSessionUser(req);
    const destination = user ? resolveUserDestination(user) : null;
    return sendJson(res, 200, {
      success: true,
      authenticated: Boolean(user),
      user: buildSafeUserPayload(user),
      redirect_url: destination && destination.valid ? destination.target : null
    });
  }

  // 7. POST /api/auth/logout
  if (pathname === '/api/auth/logout' && req.method === 'POST') {
    const token = extractSessionToken(req);
    const user = token ? db.getUserBySessionToken(token) : null;
    if (token) db.deleteSession(token);
    if (user) {
      db.recordAuditLog({
        actorUserId: user.id,
        actorRole: user.role,
        targetUserId: user.id,
        action: 'LOGOUT',
        status: 'success',
        ipAddress: getClientIp(req),
        userAgent: req.headers['user-agent'] || ''
      });
    }

    const clearCookie = `miqat_session=; Path=/; HttpOnly; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT`;
    return sendJson(res, 200, { success: true }, { 'Set-Cookie': clearCookie });
  }

  // 7b. GET /api/account (Authoritative Customer Account Profile)
  if (pathname === '/api/account' && req.method === 'GET') {
    const user = getSessionUser(req);
    if (!user) {
      return sendJson(res, 401, { success: false, error: 'AUTH_REQUIRED', message: 'Authentication required' });
    }
    const freshUser = db.getUserById(user.id);
    if (!freshUser) {
      return sendJson(res, 404, { success: false, error: 'USER_NOT_FOUND', message: 'User record not found' });
    }
    return sendJson(res, 200, {
      success: true,
      user: freshUser
    });
  }

  // 7c. PUT/PATCH /api/account (Update Permitted Contact Fields: Phone & Email)
  if (pathname === '/api/account' && (req.method === 'PUT' || req.method === 'PATCH')) {
    try {
      const user = getSessionUser(req);
      if (!user) {
        return sendJson(res, 401, { success: false, error: 'AUTH_REQUIRED', message: 'Authentication required' });
      }

      const body = await parseJsonBody(req);

      // Name is strictly immutable through this account-update operation
      if (body.name !== undefined && body.name !== user.name) {
        return sendJson(res, 400, {
          success: false,
          error: 'NAME_IMMUTABLE',
          message: 'Modifying customer name is not permitted to preserve identity and booking integrity.'
        });
      }

      // Permitted update fields: phone, email
      let newPhone = user.phone;
      let newEmail = user.email;

      if (body.phone !== undefined) {
        const rawPhone = String(body.phone).trim();
        if (!rawPhone) {
          return sendJson(res, 400, {
            success: false,
            error: 'PHONE_EMPTY',
            message: 'Phone number cannot be empty.'
          });
        }
        const cleanPhone = db.normalizePhone(rawPhone);
        const egPhoneRegex = /^01[0125][0-9]{8}$/;
        if (!egPhoneRegex.test(cleanPhone)) {
          return sendJson(res, 400, {
            success: false,
            error: 'PHONE_INVALID',
            message: 'Invalid Egyptian mobile number format. Must be 11 digits starting with 01.'
          });
        }

        // Check uniqueness if changing
        if (cleanPhone !== user.phone) {
          const conflict = db.checkPhoneOrEmailExists(cleanPhone, null, user.id);
          if (conflict && conflict.conflict === 'phone') {
            return sendJson(res, 409, {
              success: false,
              error: 'PHONE_EXISTS',
              message: 'Phone number is already registered to another account.'
            });
          }
        }
        newPhone = cleanPhone;
      }

      if (body.email !== undefined) {
        const rawEmail = body.email ? String(body.email).trim() : '';
        if (rawEmail) {
          const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/;
          if (!emailRegex.test(rawEmail)) {
            return sendJson(res, 400, {
              success: false,
              error: 'EMAIL_INVALID',
              message: 'Invalid email address format.'
            });
          }

          // Check uniqueness if changing
          if (!user.email || rawEmail.toLowerCase() !== user.email.toLowerCase()) {
            const conflict = db.checkPhoneOrEmailExists(null, rawEmail, user.id);
            if (conflict && conflict.conflict === 'email') {
              return sendJson(res, 409, {
                success: false,
                error: 'EMAIL_EXISTS',
                message: 'Email address is already registered to another account.'
              });
            }
          }
          newEmail = rawEmail;
        } else {
          newEmail = null;
        }
      }

      const updatedUser = db.updateUserProfile(user.id, { phone: newPhone, email: newEmail });

      return sendJson(res, 200, {
        success: true,
        message: 'Account updated successfully',
        user: updatedUser
      });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: 'SERVER_ERROR', message: err.message });
    }
  }

  // 7c. GET /api/company/dashboard (Partner Company Dashboard Analytics)
  if (pathname === '/api/company/dashboard' && req.method === 'GET') {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) {
      return sendJson(res, 401, { success: false, error: 'Authentication required' });
    }
    if (sessionUser.role !== 'company' && sessionUser.role !== 'partner_company') {
      return sendJson(res, 403, { success: false, error: 'Partner company authorization required' });
    }

    const companyId = companyPortal.companyIdForUser(sessionUser);
    if (!companyId) return sendJson(res, 403, { success: false, error: 'COMPANY_NOT_LINKED' });
    const period = searchParams.get('period') || 'all';
    const specificDate = searchParams.get('date') || null;
    const metrics = companyPortal.getDashboard(companyId, period, specificDate);

    return sendJson(res, 200, {
      success: true,
      data: metrics
    });
  }

  // 7d. GET /api/company/profile (Partner Company Profile)
  if (pathname === '/api/company/profile' && req.method === 'GET') {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) {
      return sendJson(res, 401, { success: false, error: 'Authentication required' });
    }
    if (sessionUser.role !== 'company' && sessionUser.role !== 'partner_company') {
      return sendJson(res, 403, { success: false, error: 'Partner company authorization required' });
    }

    const freshUser = db.getUserById(sessionUser.id) || sessionUser;

    return sendJson(res, 200, {
      success: true,
      company: {
        id: sessionUser.company_id || freshUser.id,
        user_id: freshUser.id,
        name: freshUser.name || 'شركة الدرة للسياحة',
        company_name: freshUser.company_name || 'شركة الدرة للسياحة',
        company_name_en: freshUser.company_name_en || 'AL DORRA TRAVEL',
        responsible_person: freshUser.responsible_person || 'محمد سعيد',
        phone: freshUser.phone || '01156379990',
        whatsapp: freshUser.whatsapp || freshUser.phone || '01156379990',
        email: freshUser.email || 'aldorra@gmail.com',
        governorate: freshUser.governorate || 'الجيزة',
        address: freshUser.address || 'شارع الهرم، الجيزة، مصر',
        license_number: freshUser.license_number || '47852',
        commercial_registry: freshUser.commercial_registry || 'CR-104928',
        role: freshUser.role || 'company',
        status: freshUser.status || 'active',
        contract: {
          ref: freshUser.contract_ref || 'MQ-CTR-2025-084',
          start_date: freshUser.contract_start || '2025-01-01',
          end_date: freshUser.contract_end || '2026-12-31',
          signed_at: freshUser.contract_signed_at || '2024-12-20',
          partnership_level: freshUser.partnership_level || 'platinum',
          status: freshUser.contract_status || 'active'
        },
        created_at: freshUser.created_at,
        updated_at: freshUser.updated_at
      }
    });
  }

  // 7d-2. PUT /api/company/profile (Update Permitted Company Contact Information)
  if (pathname === '/api/company/profile' && req.method === 'PUT') {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) {
      return sendJson(res, 401, { success: false, error: 'Authentication required' });
    }
    if (sessionUser.role !== 'company' && sessionUser.role !== 'partner_company') {
      return sendJson(res, 403, { success: false, error: 'Partner company authorization required' });
    }

    try {
      const body = await parseJsonBody(req);
      const freshUser = db.getUserById(sessionUser.id) || sessionUser;

      // 1. Strict Protected Fields Validation & Tampering Detection
      // Reject any attempt to modify non-editable identity or contract fields
      const protectedKeys = [
        'company_name', 'company_name_en', 'license_number', 'commercial_registry',
        'id', 'user_id', 'role', 'status', 'contract', 'contract_ref', 'contract_start',
        'contract_end', 'contract_signed_at', 'contract_status', 'partnership_level'
      ];

      for (const key of protectedKeys) {
        if (body[key] !== undefined) {
          const currentVal = freshUser[key];
          if (typeof body[key] === 'object' || (currentVal !== undefined && String(body[key]) !== String(currentVal))) {
            return sendJson(res, 400, {
              success: false,
              error: `Protected field '${key}' cannot be modified. Official identity, licensing, and contract records are permanently read-only.`
            });
          }
        }
      }

      // 2. Validate Permitted Fields
      const { responsible_person, phone, whatsapp, email, governorate, address } = body;

      if (!responsible_person || typeof responsible_person !== 'string' || responsible_person.trim().length < 2) {
        return sendJson(res, 400, { success: false, error: 'Responsible person name is required (at least 2 characters)' });
      }

      const cleanPhone = phone ? String(phone).trim().replace(/\s+/g, '') : '';
      if (!cleanPhone || !/^01[0125][0-9]{8}$/.test(cleanPhone)) {
        return sendJson(res, 400, { success: false, error: 'Valid Egyptian mobile phone number is required (11 digits starting with 01)' });
      }

      let cleanWhatsapp = null;
      if (whatsapp && String(whatsapp).trim()) {
        cleanWhatsapp = String(whatsapp).trim().replace(/\s+/g, '');
        if (!/^01[0125][0-9]{8}$/.test(cleanWhatsapp) && !/^\+?[0-9]{10,15}$/.test(cleanWhatsapp)) {
          return sendJson(res, 400, { success: false, error: 'Invalid WhatsApp phone number format' });
        }
      }

      let cleanEmail = null;
      if (email && String(email).trim()) {
        cleanEmail = String(email).trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
          return sendJson(res, 400, { success: false, error: 'Invalid email address format' });
        }
      }

      if (!governorate || typeof governorate !== 'string' || governorate.trim().length === 0) {
        return sendJson(res, 400, { success: false, error: 'Governorate is required' });
      }

      if (!address || typeof address !== 'string' || address.trim().length < 3) {
        return sendJson(res, 400, { success: false, error: 'Headquarters address is required (at least 3 characters)' });
      }

      // 3. Persist authorized modifications via database helper
      const updatedUser = db.updateCompanyProfile(freshUser.id, {
        responsible_person: responsible_person.trim(),
        phone: cleanPhone,
        whatsapp: cleanWhatsapp,
        email: cleanEmail,
        governorate: governorate.trim(),
        address: address.trim()
      });

      return sendJson(res, 200, {
        success: true,
        message: 'Company profile updated successfully',
        company: {
          id: sessionUser.company_id || updatedUser.id,
          user_id: updatedUser.id,
          name: updatedUser.name,
          company_name: updatedUser.company_name,
          company_name_en: updatedUser.company_name_en,
          responsible_person: updatedUser.responsible_person,
          phone: updatedUser.phone,
          whatsapp: updatedUser.whatsapp,
          email: updatedUser.email,
          governorate: updatedUser.governorate,
          address: updatedUser.address,
          license_number: updatedUser.license_number,
          commercial_registry: updatedUser.commercial_registry,
          role: updatedUser.role,
          status: updatedUser.status,
          contract: {
            ref: updatedUser.contract_ref,
            start_date: updatedUser.contract_start,
            end_date: updatedUser.contract_end,
            signed_at: updatedUser.contract_signed_at,
            partnership_level: updatedUser.partnership_level,
            status: updatedUser.contract_status
          },
          updated_at: updatedUser.updated_at
        }
      });
    } catch (err) {
      console.error('Failed to update company profile:', err);
      return sendJson(res, 500, { success: false, error: 'Failed to update company profile' });
    }
  }

  // 7e. GET /api/company/bookings (Partner Company Bookings List)
  if (pathname === '/api/company/bookings' && req.method === 'GET') {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) {
      return sendJson(res, 401, { success: false, error: 'Authentication required' });
    }
    if (sessionUser.role !== 'company' && sessionUser.role !== 'partner_company') {
      return sendJson(res, 403, { success: false, error: 'Partner company authorization required' });
    }

    const search = searchParams.get('search') || '';
    const program = searchParams.get('program') || '';
    const dateFrom = searchParams.get('dateFrom') || '';
    const dateTo = searchParams.get('dateTo') || '';
    const bookingStatus = searchParams.get('bookingStatus') || '';
    const paymentStatus = searchParams.get('paymentStatus') || '';

    const companyId = companyPortal.companyIdForUser(sessionUser);
    if (!companyId) return sendJson(res, 403, { success: false, error: 'COMPANY_NOT_LINKED' });
    const result = companyPortal.listBookings(companyId, { search, program, dateFrom, dateTo, bookingStatus, paymentStatus });

    return sendJson(res, 200, {
      success: true,
      totalCount: result.totalCount,
      filteredCount: result.filteredCount,
      summary: result.summary,
      data: result.data
    });
  }

  // 7e-2. GET /api/company/financial-overview (Partner Company Authoritative Financial Overview & Ledger)
  if (pathname === '/api/company/financial-overview' && req.method === 'GET') {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) {
      return sendJson(res, 401, { success: false, error: 'Authentication required' });
    }
    if (sessionUser.role !== 'company' && sessionUser.role !== 'partner_company') {
      return sendJson(res, 403, { success: false, error: 'Partner company authorization required' });
    }

    const period = searchParams.get('period') || 'all';
    const search = searchParams.get('search') || '';
    const program = searchParams.get('program') || 'all';
    const source = searchParams.get('source') || 'all';
    const method = searchParams.get('method') || 'all';
    const verification = searchParams.get('verification') || 'all';

    const companyId = companyPortal.companyIdForUser(sessionUser);
    if (!companyId) return sendJson(res, 403, { success: false, error: 'COMPANY_NOT_LINKED' });
    const finData = companyPortal.financialOverview(companyId, {
      period,
      search,
      program,
      source,
      method,
      verification
    });

    return sendJson(res, 200, {
      success: true,
      data: finData
    });
  }

  // 7f. GET /api/company/bookings/:id (Single Booking Details)
  if (pathname.startsWith('/api/company/bookings/') && req.method === 'GET') {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) {
      return sendJson(res, 401, { success: false, error: 'Authentication required' });
    }
    if (sessionUser.role !== 'company' && sessionUser.role !== 'partner_company') {
      return sendJson(res, 403, { success: false, error: 'Partner company authorization required' });
    }

    const bookingId = decodeURIComponent(pathname.replace('/api/company/bookings/', '').trim());
    const companyId = companyPortal.companyIdForUser(sessionUser);
    if (!companyId) return sendJson(res, 403, { success: false, error: 'COMPANY_NOT_LINKED' });
    const booking = companyPortal.getBooking(companyId, bookingId);
    if (!booking) {
      return sendJson(res, 404, { success: false, error: 'Booking not found' });
    }

    return sendJson(res, 200, {
      success: true,
      data: booking
    });
  }

  // 7g. POST /api/company/bookings/:id/confirm (Confirm Booking)
  if (pathname.startsWith('/api/company/bookings/') && pathname.endsWith('/confirm') && req.method === 'POST') {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) return sendJson(res, 401, { success: false, error: 'Authentication required' });
    if (sessionUser.role !== 'company' && sessionUser.role !== 'partner_company') {
      return sendJson(res, 403, { success: false, error: 'Partner company authorization required' });
    }
    const bookingId = decodeURIComponent(pathname.replace('/api/company/bookings/', '').replace('/confirm', '').trim());
    const companyId = companyPortal.companyIdForUser(sessionUser);
    if (!companyId) return sendJson(res, 403, { success: false, error: 'COMPANY_NOT_LINKED' });
    const result = companyPortal.confirmBooking(companyId, bookingId, sessionUser);
    if (!result.success) return sendJson(res, result.error === 'BOOKING_NOT_FOUND' ? 404 : 400, result);
    return sendJson(res, 200, result);
  }

  // 7h. POST /api/company/bookings/:id/report-payment (Report Remaining Payment Received)
  if (pathname.startsWith('/api/company/bookings/') && pathname.endsWith('/report-payment') && req.method === 'POST') {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) return sendJson(res, 401, { success: false, error: 'Authentication required' });
    if (sessionUser.role !== 'company' && sessionUser.role !== 'partner_company') {
      return sendJson(res, 403, { success: false, error: 'Partner company authorization required' });
    }
    const bookingId = decodeURIComponent(pathname.replace('/api/company/bookings/', '').replace('/report-payment', '').trim());
    const body = await parseJsonBody(req);
    const companyId = companyPortal.companyIdForUser(sessionUser);
    if (!companyId) return sendJson(res, 403, { success: false, error: 'COMPANY_NOT_LINKED' });
    const result = companyPortal.reportPayment(companyId, bookingId, body, sessionUser);
    if (!result.success) return sendJson(res, result.error === 'BOOKING_NOT_FOUND' ? 404 : 400, result);
    return sendJson(res, 200, result);
  }

  // 7i. POST /api/company/bookings/:id/reject (Reject Booking with Reason)
  if (pathname.startsWith('/api/company/bookings/') && pathname.endsWith('/reject') && req.method === 'POST') {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) return sendJson(res, 401, { success: false, error: 'Authentication required' });
    if (sessionUser.role !== 'company' && sessionUser.role !== 'partner_company') {
      return sendJson(res, 403, { success: false, error: 'Partner company authorization required' });
    }
    const bookingId = decodeURIComponent(pathname.replace('/api/company/bookings/', '').replace('/reject', '').trim());
    const body = await parseJsonBody(req);
    const companyId = companyPortal.companyIdForUser(sessionUser);
    if (!companyId) return sendJson(res, 403, { success: false, error: 'COMPANY_NOT_LINKED' });
    const result = companyPortal.rejectBooking(companyId, bookingId, body, sessionUser);
    if (!result.success) return sendJson(res, result.error === 'BOOKING_NOT_FOUND' ? 404 : 400, result);
    return sendJson(res, 200, result);
  }

  // 7j. POST /api/company/bookings/:id/request-program-change (Propose Program Replacement)
  if (pathname.startsWith('/api/company/bookings/') && pathname.endsWith('/request-program-change') && req.method === 'POST') {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) return sendJson(res, 401, { success: false, error: 'Authentication required' });
    if (sessionUser.role !== 'company' && sessionUser.role !== 'partner_company') {
      return sendJson(res, 403, { success: false, error: 'Partner company authorization required' });
    }
    const bookingId = decodeURIComponent(pathname.replace('/api/company/bookings/', '').replace('/request-program-change', '').trim());
    const body = await parseJsonBody(req);
    const companyId = companyPortal.companyIdForUser(sessionUser);
    if (!companyId) return sendJson(res, 403, { success: false, error: 'COMPANY_NOT_LINKED' });
    const result = companyPortal.requestProgramChange(companyId, bookingId, body, sessionUser);
    if (!result.success) return sendJson(res, result.error === 'BOOKING_NOT_FOUND' ? 404 : 400, result);
    return sendJson(res, 200, result);
  }

  // 7k. GET /api/company/programs (Partner Company Programs List & Summary)
  if (pathname === '/api/company/programs' && req.method === 'GET') {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) return sendJson(res, 401, { success: false, error: 'Authentication required' });
    if (sessionUser.role !== 'company' && sessionUser.role !== 'partner_company') {
      return sendJson(res, 403, { success: false, error: 'Partner company authorization required' });
    }

    const filters = {
      search: searchParams.get('search') || '',
      category: searchParams.get('category') || 'all',
      type: searchParams.get('type') || 'all',
      status: searchParams.get('status') || 'all',
      availability: searchParams.get('availability') || 'all',
      dateFrom: searchParams.get('dateFrom') || '',
      dateTo: searchParams.get('dateTo') || '',
      minPrice: searchParams.get('minPrice') || '',
      maxPrice: searchParams.get('maxPrice') || '',
      duration: searchParams.get('duration') || 'all'
    };

    const companyId = companyPortal.companyIdForUser(sessionUser);
    if (!companyId) return sendJson(res, 403, { success: false, error: 'COMPANY_NOT_LINKED' });
    const result = companyPortal.listPrograms(companyId, filters);

    return sendJson(res, 200, {
      success: true,
      data: result.data,
      summary: result.summary,
      totalCount: result.totalCount
    });
  }

  // 7l. GET /api/company/programs/:id (Single Program Details & Booking Stats)
  if (pathname.startsWith('/api/company/programs/') && !pathname.includes('/upload') && req.method === 'GET') {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) return sendJson(res, 401, { success: false, error: 'Authentication required' });
    if (sessionUser.role !== 'company' && sessionUser.role !== 'partner_company') {
      return sendJson(res, 403, { success: false, error: 'Partner company authorization required' });
    }

    const programId = decodeURIComponent(pathname.replace('/api/company/programs/', '').trim());
    const companyId = companyPortal.companyIdForUser(sessionUser);
    if (!companyId) return sendJson(res, 403, { success: false, error: 'COMPANY_NOT_LINKED' });
    const program = companyPortal.getProgram(companyId, programId);
    if (!program) {
      return sendJson(res, 404, { success: false, error: 'Program not found' });
    }

    return sendJson(res, 200, {
      success: true,
      data: program
    });
  }

  // 7m. POST /api/company/programs (Create New Program)
  if (pathname === '/api/company/programs' && req.method === 'POST') {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) return sendJson(res, 401, { success: false, error: 'Authentication required' });
    if (sessionUser.role !== 'company' && sessionUser.role !== 'partner_company') {
      return sendJson(res, 403, { success: false, error: 'Partner company authorization required' });
    }

    const body = await parseJsonBody(req);
    const companyId = companyPortal.companyIdForUser(sessionUser);
    if (!companyId) return sendJson(res, 403, { success: false, error: 'COMPANY_NOT_LINKED' });
    const result = companyPortal.createProgram(companyId, body, sessionUser);
    if (!result.success) return sendJson(res, 400, result);
    return sendJson(res, 201, result);
  }

  // 7n. PUT /api/company/programs/:id (Update Program Details / Pricing / Dates)
  if (pathname.startsWith('/api/company/programs/') && req.method === 'PUT') {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) return sendJson(res, 401, { success: false, error: 'Authentication required' });
    if (sessionUser.role !== 'company' && sessionUser.role !== 'partner_company') {
      return sendJson(res, 403, { success: false, error: 'Partner company authorization required' });
    }

    const programId = decodeURIComponent(pathname.replace('/api/company/programs/', '').trim());
    const body = await parseJsonBody(req);
    const companyId = companyPortal.companyIdForUser(sessionUser);
    if (!companyId) return sendJson(res, 403, { success: false, error: 'COMPANY_NOT_LINKED' });
    const result = companyPortal.updateProgram(companyId, programId, body, sessionUser);
    if (!result.success) return sendJson(res, result.error === 'PROGRAM_NOT_FOUND' ? 404 : 400, result);
    return sendJson(res, 200, result);
  }

  // 7o. DELETE /api/company/programs/:id (Archive or Delete Program)
  if (pathname.startsWith('/api/company/programs/') && req.method === 'DELETE') {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) return sendJson(res, 401, { success: false, error: 'Authentication required' });
    if (sessionUser.role !== 'company' && sessionUser.role !== 'partner_company') {
      return sendJson(res, 403, { success: false, error: 'Partner company authorization required' });
    }

    const programId = decodeURIComponent(pathname.replace('/api/company/programs/', '').trim());
    const companyId = companyPortal.companyIdForUser(sessionUser);
    if (!companyId) return sendJson(res, 403, { success: false, error: 'COMPANY_NOT_LINKED' });
    const result = companyPortal.deleteProgram(companyId, programId, sessionUser);
    if (!result.success) return sendJson(res, result.error === 'PROGRAM_NOT_FOUND' ? 404 : 400, result);
    return sendJson(res, 200, result);
  }

  // A contracted company's own documents: list, upload, read. The owner is
  // always the company of the session; a company_id in the request is ignored,
  // so one company can never see or write another's files.
  if (pathname === '/api/company/documents' && req.method === 'GET') {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) return sendJson(res, 401, { success: false, error: 'AUTH_REQUIRED' });
    if (sessionUser.role !== 'company' && sessionUser.role !== 'partner_company') {
      return sendJson(res, 403, { success: false, error: 'Partner company authorization required' });
    }
    const companyId = companyPortal.companyIdForUser(sessionUser);
    if (!companyId) return sendJson(res, 403, { success: false, error: 'COMPANY_NOT_LINKED' });
    try {
      const store = require('./repos/documentStore');
      const rows = store.list('company', companyId, 200);
      return sendJson(res, 200, { success: true, company_id: companyId, count: rows.length, data: rows });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: 'DOCUMENTS_READ_FAILED' });
    }
  }

  if (pathname === '/api/company/documents' && req.method === 'POST') {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) return sendJson(res, 401, { success: false, error: 'AUTH_REQUIRED' });
    if (sessionUser.role !== 'company' && sessionUser.role !== 'partner_company') {
      return sendJson(res, 403, { success: false, error: 'Partner company authorization required' });
    }
    const companyId = companyPortal.companyIdForUser(sessionUser);
    if (!companyId) return sendJson(res, 403, { success: false, error: 'COMPANY_NOT_LINKED' });
    try {
      const body = await readUploadBody(req);
      const store = require('./repos/documentStore');
      const row = store.save({
        ownerType: 'company',
        ownerId: companyId,
        kind: body && body.kind,
        filename: body && body.filename,
        data: body && body.data,
        uploadedByUserId: sessionUser.id,
        actorRole: sessionUser.role,
        // A company's document is not approved until the administrator says so.
        reviewStatus: 'pending'
      });
      return sendJson(res, 201, { success: true, data: row });
    } catch (err) {
      return sendJson(res, err.status || 500, { success: false, error: err.code || 'DOCUMENT_UPLOAD_FAILED', message: err.message });
    }
  }

  const companyDocFile = pathname.match(/^\/api\/company\/documents\/([^/]+)\/file$/);
  if (companyDocFile && req.method === 'GET') {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) return sendJson(res, 401, { success: false, error: 'AUTH_REQUIRED' });
    if (sessionUser.role !== 'company' && sessionUser.role !== 'partner_company') {
      return sendJson(res, 403, { success: false, error: 'Partner company authorization required' });
    }
    const companyId = companyPortal.companyIdForUser(sessionUser);
    if (!companyId) return sendJson(res, 403, { success: false, error: 'COMPANY_NOT_LINKED' });
    try {
      const store = require('./repos/documentStore');
      const file = store.readForOwner(decodeURIComponent(companyDocFile[1]), 'company', companyId);
      if (!file) return sendJson(res, 404, { success: false, error: 'DOCUMENT_NOT_FOUND' });
      return sendDocumentBytes(res, file);
    } catch (err) {
      return sendJson(res, 500, { success: false, error: 'DOCUMENT_READ_FAILED' });
    }
  }

  // 7p. POST /api/company/upload (Image Upload with Persistence)
  if (pathname === '/api/company/upload' && req.method === 'POST') {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) return sendJson(res, 401, { success: false, error: 'Authentication required' });
    if (sessionUser.role !== 'company' && sessionUser.role !== 'partner_company') {
      return sendJson(res, 403, { success: false, error: 'Partner company authorization required' });
    }
    // Every other company route answers COMPANY_NOT_LINKED for an account with no
    // company behind it. This one took the role and stopped, so an account with no
    // company link could still write an image into the shared uploads directory.
    const uploadCompanyId = companyPortal.companyIdForUser(sessionUser);
    if (!uploadCompanyId) return sendJson(res, 403, { success: false, error: 'COMPANY_NOT_LINKED' });

    try {
      const body = await parseJsonBody(req);
      const { image, filename } = body;
      if (!image) {
        return sendJson(res, 400, { success: false, error: 'No image data provided' });
      }

      // Check format and size
      const matches = image.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
      if (!matches || matches.length !== 3) {
        return sendJson(res, 400, { success: false, error: 'Invalid base64 image data' });
      }

      const mimeType = matches[1];
      const base64Data = matches[2];
      const buffer = Buffer.from(base64Data, 'base64');

      if (buffer.length > 5 * 1024 * 1024) {
        return sendJson(res, 400, { success: false, error: 'Image size exceeds maximum limit of 5MB' });
      }

      let ext = '.jpg';
      if (mimeType === 'image/png') ext = '.png';
      else if (mimeType === 'image/webp') ext = '.webp';
      else if (mimeType === 'image/jpeg') ext = '.jpg';
      else {
        return sendJson(res, 400, { success: false, error: 'Unsupported image type. Allowed: JPG, PNG, WebP' });
      }

      const file = uploadStore.save('image', filename || 'program-img', ext, buffer);
      return sendJson(res, 200, { success: true, ...file });
    } catch (err) {
      if (err.status && String(err.code).startsWith('UPLOAD_')) return sendJson(res, err.status, { success: false, error: err.code });
      console.error('Image upload error:', err);
      return sendJson(res, 500, { success: false, error: 'Failed to process image upload' });
    }
  }

  // 7q. GET /api/company/notifications (Partner Company Notifications Feed & Filters)
  if (pathname === '/api/company/notifications' && req.method === 'GET') {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) return sendJson(res, 401, { success: false, error: 'Authentication required' });
    if (sessionUser.role !== 'company' && sessionUser.role !== 'partner_company') {
      return sendJson(res, 403, { success: false, error: 'Partner company authorization required' });
    }

    const period = searchParams.get('period') || '';
    const dateFrom = searchParams.get('dateFrom') || '';
    const dateTo = searchParams.get('dateTo') || '';
    const type = searchParams.get('type') || '';
    const status = searchParams.get('status') || '';
    const bookingRef = searchParams.get('bookingRef') || '';
    const search = searchParams.get('search') || '';

    const companyId = companyPortal.companyIdForUser(sessionUser);
    if (!companyId) return sendJson(res, 403, { success: false, error: 'COMPANY_NOT_LINKED' });
    const filters = { period, dateFrom, dateTo, type, status, bookingRef, search };
    const result = companyPortal.listNotifications(companyId, filters);

    return sendJson(res, 200, {
      success: true,
      totalCount: result.summary.total,
      filteredCount: result.data.length,
      data: result.data
    });
  }

  // 7r. GET /api/company/notifications/summary (Partner Company Notifications Summary KPI)
  if (pathname === '/api/company/notifications/summary' && req.method === 'GET') {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) return sendJson(res, 401, { success: false, error: 'Authentication required' });
    if (sessionUser.role !== 'company' && sessionUser.role !== 'partner_company') {
      return sendJson(res, 403, { success: false, error: 'Partner company authorization required' });
    }

    const companyId = companyPortal.companyIdForUser(sessionUser);
    if (!companyId) return sendJson(res, 403, { success: false, error: 'COMPANY_NOT_LINKED' });
    const summary = companyPortal.listNotifications(companyId, {}).summary;

    return sendJson(res, 200, {
      success: true,
      data: summary
    });
  }

  // 7s. PUT /api/company/notifications/:id/read (Mark Single Notification Read / Unread)
  if (pathname.startsWith('/api/company/notifications/') && pathname.endsWith('/read') && req.method === 'PUT') {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) return sendJson(res, 401, { success: false, error: 'Authentication required' });
    if (sessionUser.role !== 'company' && sessionUser.role !== 'partner_company') {
      return sendJson(res, 403, { success: false, error: 'Partner company authorization required' });
    }

    const notifId = decodeURIComponent(pathname.replace('/api/company/notifications/', '').replace('/read', '').trim());
    const body = await parseJsonBody(req).catch(() => ({}));
    const isUnread = Boolean(body.unread);

    const companyId = companyPortal.companyIdForUser(sessionUser);
    if (!companyId) return sendJson(res, 403, { success: false, error: 'COMPANY_NOT_LINKED' });
    const updated = companyPortal.markNotificationRead(companyId, notifId, isUnread);

    return sendJson(res, 200, {
      success: true,
      data: updated || { id: notifId, unread: isUnread }
    });
  }

  // 7t. PUT /api/company/notifications/mark-all-read (Mark All Notifications Read)
  if (pathname === '/api/company/notifications/mark-all-read' && req.method === 'PUT') {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) return sendJson(res, 401, { success: false, error: 'Authentication required' });
    if (sessionUser.role !== 'company' && sessionUser.role !== 'partner_company') {
      return sendJson(res, 403, { success: false, error: 'Partner company authorization required' });
    }

    const companyId = companyPortal.companyIdForUser(sessionUser);
    if (!companyId) return sendJson(res, 403, { success: false, error: 'COMPANY_NOT_LINKED' });
    companyPortal.markAllNotificationsRead(companyId);

    return sendJson(res, 200, {
      success: true,
      message: 'All notifications marked as read'
    });
  }

  // 7u. GET /api/partner-hub/overview (Miqat Partner Hub Overview Data)
  if (pathname === '/api/partner-hub/overview' && req.method === 'GET') {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) {
      return sendJson(res, 401, { success: false, error: 'Authentication required' });
    }

    const isEligible = sessionUser.role === 'new_company' ||
      (sessionUser.role === 'company' && sessionUser.contract_status !== 'active' && sessionUser.application_status === 'pending_review');

    if (!isEligible) {
      const dest = resolveUserDestination(sessionUser);
      return sendJson(res, 403, {
        success: false,
        error: 'FORBIDDEN',
        message: 'Miqat Partner Hub is restricted to company partner applicants under review',
        redirect_url: dest.valid ? dest.target : 'login.html'
      });
    }

    const applicationStatus = sessionUser.application_status || 'pending_review';
    const submittedAt = sessionUser.application_submitted_at || '2026-11-01T10:00:00.000Z';

    const data = {
      user: {
        id: sessionUser.id,
        name: sessionUser.name,
        company_name: sessionUser.company_name || sessionUser.name,
        company_name_en: sessionUser.company_name_en || 'New Tourism Partner Agency',
        responsible_person: sessionUser.responsible_person || 'مقدم الطلب (حساب تجريبي)',
        phone: sessionUser.phone,
        email: sessionUser.email,
        governorate: sessionUser.governorate || 'cairo',
        address: sessionUser.address || 'شارع التحرير، الدقي، الجيزة',
        whatsapp: sessionUser.whatsapp || sessionUser.phone,
        role: sessionUser.role,
        status: sessionUser.status || 'pending_review',
        application_status: applicationStatus,
        application_submitted_at: submittedAt,
        application_notes: sessionUser.application_notes || 'طلب شراكة جديد قيد المراجعة الإدارية والتحقق من المستندات'
      },
      application: {
        status: applicationStatus,
        status_ar: 'قيد المراجعة الإدارية والتحقق',
        status_en: 'Administrative Review & Verification',
        submitted_at: submittedAt,
        estimated_review_hours: 48,
        estimated_review_time_ar: '٤٨ ساعة عمل',
        estimated_review_time_en: '48 business hours',
        advisor: {
          name_ar: 'أحمد ممدوح',
          name_en: 'Ahmed Mamdouh',
          title_ar: 'مستشار اعتماد الشركاء الجدد',
          title_en: 'Partner Onboarding Advisor',
          phone: '01156379991',
          phone_ar: '٠١١٥٦٣٧٩٩٩١',
          whatsapp: '01156379991',
          whatsapp_ar: '٠١١٥٦٣٧٩٩٩١',
          email: 'partners@miqat.me',
          hotline: '19854',
          hotline_ar: '١٩٨٥٤',
          // The promise on this card is read from working_hours on every request,
          // through the same summary the SLA settings panel shows.
          working_hours_ar: slaRepo.workingHoursSummary().ar || '—',
          working_hours_en: slaRepo.workingHoursSummary().en || '—'
        },
        stages: [
          {
            id: 1,
            key: 'registration',
            title_ar: 'إنشاء الحساب المبدئي',
            title_en: 'Initial Account Creation',
            desc_ar: 'تم تسجيل بيانات الشركة الأولية بنجاح وإنشاء الملف التعريفي.',
            desc_en: 'Initial company details submitted and account profile established.',
            status: 'completed',
            date_ar: '١ نوفمبر ٢٠٢٦',
            date_en: '1 Nov 2026'
          },
          {
            id: 2,
            key: 'review',
            title_ar: 'فحص المستندات والترخيص السياحي',
            title_en: 'Document & License Verification',
            desc_ar: 'جاري فحص السجل التجاري وترخيص وزارة السياحة (فئة أ) ومطابقة الحساب البنكي.',
            desc_en: 'Commercial register, Ministry of Tourism license (Cat A), and bank details under verification.',
            status: 'current',
            date_ar: 'جاري الآن (خلال ٤٨ ساعة عمل)',
            date_en: 'In Progress (within 48 business hours)'
          },
          {
            id: 3,
            key: 'agreement',
            title_ar: 'توقيع اتفاقية الشراكة والربط',
            title_en: 'Partnership Agreement & Digital Signing',
            desc_ar: 'إصدار مسودة العقد الإلكتروني واعتماد الشروط والحوافز والربط التشغيلي.',
            desc_en: 'Digital contract issuance, terms confirmation, and operational dispatch setup.',
            status: 'upcoming',
            date_ar: 'المرحلة التالية',
            date_en: 'Next Step'
          },
          {
            id: 4,
            key: 'activation',
            title_ar: 'تفعيل البوابة ونشر برامج العمرة',
            title_en: 'Portal Activation & Program Listing',
            desc_ar: 'منح صلاحية الوصول للوحة التحكم وإضافة برامج الرحلات واستقبال طلبات الحجز المباشرة.',
            desc_en: 'Granting full portal access, publishing Umrah packages, and receiving qualified leads.',
            status: 'upcoming',
            date_ar: 'المرحلة النهائية',
            date_en: 'Final Stage'
          }
        ],
        documents: (function () {
          // The files this applicant actually uploaded, read from the documents
          // table. No rows means nothing was uploaded and the page says so.
          const ownerIds = [
            db.findCompanyIdForUser(sessionUser),
            db.findApplicationIdForUser(sessionUser),
            sessionUser.id
          ].filter(Boolean);
          const kindNames = {
            license: { ar: 'ترخيص وزارة السياحة', en: 'Tourism Ministry License' },
            commercial_registry: { ar: 'السجل التجاري', en: 'Commercial Register' },
            tax_card: { ar: 'البطاقة الضريبية', en: 'Tax Card' },
            bank_certificate: { ar: 'شهادة حساب بنكي', en: 'Bank Account Certificate' },
            iata: { ar: 'شهادة أياتا', en: 'IATA Certificate' }
          };
          const sizeOf = (bytes) => {
            const n = Number(bytes || 0);
            if (!n) return null;
            if (n >= 1024 * 1024) return { ar: (n / (1024 * 1024)).toFixed(1) + ' ميجابايت', en: (n / (1024 * 1024)).toFixed(1) + ' MB' };
            return { ar: Math.round(n / 1024) + ' كيلوبايت', en: Math.round(n / 1024) + ' KB' };
          };
          const statusNames = {
            pending: { ar: 'قيد الفحص والتدقيق', en: 'Under Verification' },
            approved: { ar: 'معتمد', en: 'Approved' },
            rejected: { ar: 'مرفوض', en: 'Rejected' }
          };
          return db.getApplicantDocuments(ownerIds).map((d) => {
            const name = kindNames[d.kind] || { ar: d.kind || 'مستند', en: d.kind || 'Document' };
            const st = statusNames[d.review_status] || { ar: d.review_status || 'مرفوع', en: d.review_status || 'Uploaded' };
            const size = sizeOf(d.byte_size);
            return {
              id: d.id,
              kind: d.kind,
              name_ar: name.ar,
              name_en: name.en,
              file_name: d.filename,
              status: d.review_status,
              status_ar: st.ar,
              status_en: st.en,
              size_ar: size ? size.ar : null,
              size_en: size ? size.en : null,
              uploaded_at: d.created_at
            };
          });
        })()
      }
    };

    return sendJson(res, 200, {
      success: true,
      data
    });
  }

  // 8. POST /api/requests (Submit Program Details Inquiry)
  if (pathname === '/api/requests' && req.method === 'POST') {
    try {
      const body = await parseJsonBody(req);
      const sessionUser = getSessionUser(req);

      const customerId = sessionUser ? sessionUser.id : (body.customerId || null);
      const customerName = (sessionUser ? sessionUser.name : body.customerName || '').trim();
      const customerPhone = (sessionUser ? sessionUser.phone : body.customerPhone || '').trim();
      const customerEmail = (sessionUser ? sessionUser.email : body.customerEmail || '').trim() || null;
      const customerGovernorate = sessionUser ? sessionUser.governorate : (body.customerGovernorate || null);
      const programId = (body.programId || '').trim();
      const notes = (body.notes || '').trim() || null;

      // Validation
      if (!customerName) {
        return sendJson(res, 400, { success: false, error: 'Customer name is required' });
      }
      if (!customerPhone) {
        return sendJson(res, 400, { success: false, error: 'Customer phone is required' });
      }
      if (!programId) {
        return sendJson(res, 400, { success: false, error: 'Program ID is required' });
      }

      // Create persistent database record
      const requestRecord = db.createRequest({
        customerId,
        customerName,
        customerPhone,
        customerEmail,
        customerGovernorate,
        programId,
        notes,
        dueAt: (body && (body.due_date || body.dueAt)) || null
      });

      // Prepare official WhatsApp notification dispatch payload
      const waInfo = whatsapp.generateWhatsAppUrl({
        requestId: requestRecord.id,
        customerName: requestRecord.customer_name,
        customerPhone: requestRecord.customer_phone,
        programName: requestRecord.program_name,
        programCategory: requestRecord.program_category,
        timestamp: requestRecord.created_at
      });

      return sendJson(res, 201, {
        success: true,
        request: requestRecord,
        whatsapp: {
          recipientLocal: waInfo.recipientDisplay,
          recipientIntl: waInfo.recipientPhone,
          messageText: waInfo.messageText,
          waLink: waInfo.waLink,
          status: 'ready_to_send',
          instructionAr: 'اضغط على زر فتح واتساب للانتقال إلى المحادثة المباشرة مع فريق ميقات (يرجى الضغط على زر إرسال في واتساب).'
        }
      });
    } catch (err) {
      console.error('Request creation error:', err);
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  // 9. POST /api/requests/:id/whatsapp-dispatched
  if (pathname.startsWith('/api/requests/') && pathname.endsWith('/whatsapp-dispatched') && req.method === 'POST') {
    const parts = pathname.split('/');
    const requestId = parts[3];
    const updated = db.recordWhatsAppDispatched(requestId);
    if (!updated) {
      return sendJson(res, 404, { success: false, error: 'Request not found' });
    }
    return sendJson(res, 200, { success: true, request: updated });
  }

  // 10. GET /api/requests (Protected Staff / Customer-Scoped Requests Retrieval)
  if (pathname === '/api/requests' && req.method === 'GET') {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) {
      return sendJson(res, 401, { success: false, error: 'AUTH_REQUIRED' });
    }
    const status = searchParams.get('status') || undefined;
    const programId = searchParams.get('programId') || undefined;
    const limit = parseInt(searchParams.get('limit') || '50', 10);
    const offset = parseInt(searchParams.get('offset') || '0', 10);

    const staffRoles = new Set(['admin', 'super_admin', 'sales_employee', 'sales_agent', 'accounts_employee', 'accountant']);
    if (staffRoles.has(sessionUser.role)) {
      const requests = db.getAllRequests({ status, programId, limit, offset });
      return sendJson(res, 200, {
        success: true,
        count: requests.length,
        data: requests
      });
    }
    if (sessionUser.role === 'customer') {
      const allReqs = db.getAllRequests({ status, programId, limit: 200, offset: 0 });
      const own = allReqs.filter(r => r.customer_id === sessionUser.id || r.customer_phone === sessionUser.phone);
      return sendJson(res, 200, {
        success: true,
        count: own.length,
        data: own
      });
    }
    return sendJson(res, 403, { success: false, error: 'FORBIDDEN_ROLE' });
  }

  // 11. PATCH /api/requests/:id (Status / Employee Assignment — Admin or Sales Staff Only)
  if (pathname.startsWith('/api/requests/') && req.method === 'PATCH') {
    try {
      const sessionUser = getSessionUser(req);
      if (!sessionUser) {
        return sendJson(res, 401, { success: false, error: 'AUTH_REQUIRED' });
      }
      if (!['admin', 'super_admin', 'sales_employee', 'sales_agent'].includes(sessionUser.role)) {
        return sendJson(res, 403, { success: false, error: 'FORBIDDEN_ROLE' });
      }
      const requestId = pathname.replace('/api/requests/', '').trim();
      const body = await parseJsonBody(req);
      const actor = sessionUser.name;

      const updated = db.updateRequestStatus(requestId, {
        status: body.status,
        assignedEmployee: body.assignedEmployee,
        notes: body.notes,
        actor
      });

      if (!updated) {
        return sendJson(res, 404, { success: false, error: 'Request not found' });
      }

      return sendJson(res, 200, { success: true, request: updated });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err.message });
    }
  }

  // ==================== PAYMENT REST APIS ====================

  // 12. GET /api/payments/preview (Authoritative Price Calculation)
  if (pathname === '/api/payments/preview' && req.method === 'GET') {
    try {
      const programId = searchParams.get('programId');
      const travelersCount = searchParams.get('travelers') || searchParams.get('travelersCount') || 1;
      const paymentOption = searchParams.get('paymentOption') || searchParams.get('option') || 'full';
      const method = searchParams.get('method') || 'card';
      const installmentsCount = searchParams.get('installments') || searchParams.get('installmentsCount') || null;
      const preview = mockPaymentService.previewPayment({ programId, travelersCount, paymentOption, method, installmentsCount });
      return sendJson(res, 200, { success: true, data: preview });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  // 13. POST /api/payments/initiate (Create Pending Payment Attempt)
  if (pathname === '/api/payments/initiate' && req.method === 'POST') {
    try {
      const sessionUser = getSessionUser(req);
      if (!sessionUser) {
        return sendJson(res, 401, { success: false, error: 'Authentication required' });
      }

      const body = await parseJsonBody(req);
      const programId = body.programId;
      const travelersCount = body.travelersCount || 1;
      const paymentOption = body.paymentOption || 'full';
      const requestId = body.requestId || null;
      const idempotencyKey = body.idempotencyKey || null;

      const payment = mockPaymentService.initiatePayment({
        customerUser: sessionUser,
        programId,
        travelersCount,
        paymentOption,
        requestId,
        idempotencyKey
      });

      return sendJson(res, 201, { success: true, payment });
    } catch (err) {
      if (err.code === 'PRICING_UNVERIFIED') {
        return sendJson(res, 422, { success: false, error: err.message, code: err.code, details: err.details });
      }
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  // 14. POST /api/payments/:reference/process (Simulate Outcome)
  if (pathname.startsWith('/api/payments/') && pathname.endsWith('/process') && req.method === 'POST') {
    try {
      const sessionUser = getSessionUser(req);
      if (!sessionUser) {
        return sendJson(res, 401, { success: false, error: 'Authentication required' });
      }

      const parts = pathname.split('/');
      const reference = parts[3];
      const body = await parseJsonBody(req);
      const scenario = body.scenario || 'success';

      const updated = mockPaymentService.processPaymentSimulation({
        paymentReference: reference,
        customerId: sessionUser.id,
        scenario
      });

      return sendJson(res, 200, { success: true, payment: updated });
    } catch (err) {
      if (err.code === 'NOT_FOUND') return sendJson(res, 404, { success: false, error: err.message });
      if (err.code === 'FORBIDDEN') return sendJson(res, 403, { success: false, error: err.message });
      if (err.code === 'CONFLICT') return sendJson(res, 409, { success: false, error: err.message });
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  // 15. GET /api/payments/my (Authenticated Customer Transactions Only)
  if (pathname === '/api/payments/my' && req.method === 'GET') {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) {
      return sendJson(res, 401, { success: false, error: 'Authentication required' });
    }

    const status = searchParams.get('status') || undefined;
    const limit = parseInt(searchParams.get('limit') || '50', 10);
    const offset = parseInt(searchParams.get('offset') || '0', 10);

    const items = db.getPaymentsByCustomerId(sessionUser.id, { status, limit, offset });
    return sendJson(res, 200, { success: true, count: items.length, data: items });
  }

  // 16. GET /api/payments/admin (Admin Only Transactions Search & Inspection)
  if (pathname === '/api/payments/admin' && req.method === 'GET') {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) {
      return sendJson(res, 401, { success: false, error: 'Authentication required' });
    }
    if (!isAdministrator(sessionUser)) {
      return sendJson(res, 403, { success: false, error: 'Admin authorization required' });
    }

    const search = searchParams.get('search') || undefined;
    const status = searchParams.get('status') || undefined;
    const limit = parseInt(searchParams.get('limit') || '50', 10);
    const offset = parseInt(searchParams.get('offset') || '0', 10);

    const items = db.getAllPaymentsAdmin({ search, status, limit, offset });
    return sendJson(res, 200, { success: true, count: items.length, data: items });
  }

  // 17. POST /api/payments/:reference/refund (Admin Only Mock Refund Execution)
  if (pathname.startsWith('/api/payments/') && pathname.endsWith('/refund') && req.method === 'POST') {
    try {
      const sessionUser = getSessionUser(req);
      if (!sessionUser) {
        return sendJson(res, 401, { success: false, error: 'Authentication required' });
      }
      if (!isAdministrator(sessionUser)) {
        return sendJson(res, 403, { success: false, error: 'Admin authorization required' });
      }

      const parts = pathname.split('/');
      const reference = parts[3];
      const body = await parseJsonBody(req);
      const reason = body.reason;

      const refunded = mockPaymentService.executeMockRefund({
        paymentReference: reference,
        reason,
        adminUser: sessionUser
      });

      return sendJson(res, 200, { success: true, payment: refunded });
    } catch (err) {
      if (err.message === 'REFUND_REASON_INVALID') {
        return sendJson(res, 400, { success: false, error: 'A valid non-empty refund reason (5-500 characters) is required.' });
      }
      if (err.message === 'PAYMENT_NOT_FOUND') {
        return sendJson(res, 404, { success: false, error: 'Payment not found' });
      }
      if (err.message === 'PAYMENT_NOT_ELIGIBLE_FOR_REFUND' || err.message === 'PAYMENT_ALREADY_REFUNDED' || err.message === 'PAYMENT_STATUS_CONFLICT') {
        return sendJson(res, 409, { success: false, error: err.message });
      }
      return sendJson(res, 500, { success: false, error: err.message });
    }
  }

  // 18. GET /api/payments/:reference (Payment & Receipt Details)
  if (pathname.startsWith('/api/payments/') && !pathname.includes('/process') && !pathname.includes('/refund') && req.method === 'GET') {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) {
      return sendJson(res, 401, { success: false, error: 'Authentication required' });
    }

    const reference = pathname.replace('/api/payments/', '').trim();
    const payment = db.getPaymentByReference(reference);
    if (!payment) {
      return sendJson(res, 404, { success: false, error: 'Payment not found' });
    }

    // Access guard: Customer must own transaction OR user must be admin
    if (!isAdministrator(sessionUser) && payment.customer_id !== sessionUser.id) {
      return sendJson(res, 403, { success: false, error: 'Access denied' });
    }

    return sendJson(res, 200, { success: true, payment });
  }

  // ==================== CLIENT PORTAL REST APIS ====================

  function clientContext(req, res) {
    const user = getSessionUser(req);
    if (!user) {
      sendJson(res, 401, { success: false, error: 'AUTH_REQUIRED' });
      return null;
    }
    if (user.role !== 'customer') {
      sendJson(res, 403, { success: false, error: 'FORBIDDEN_ROLE' });
      return null;
    }
    return user;
  }

  function clientFailure(res, err) {
    const status = err && err.status ? err.status : 500;
    return sendJson(res, status, { success: false, error: err.message, code: err.code || 'ERROR' });
  }

  if (pathname === '/api/client/summary' && req.method === 'GET') {
    const user = clientContext(req, res);
    if (!user) return;
    try { return sendJson(res, 200, { success: true, data: clientPortal.summary(user) }); }
    catch (err) { return clientFailure(res, err); }
  }

  if (pathname === '/api/client/requests' && req.method === 'GET') {
    const user = clientContext(req, res);
    if (!user) return;
    try {
      const data = clientPortal.listRequests(user);
      return sendJson(res, 200, { success: true, count: data.length, data });
    } catch (err) { return clientFailure(res, err); }
  }

  if (pathname === '/api/client/bookings' && req.method === 'GET') {
    const user = clientContext(req, res);
    if (!user) return;
    try {
      const data = clientPortal.listBookings(user);
      return sendJson(res, 200, { success: true, count: data.length, data });
    } catch (err) { return clientFailure(res, err); }
  }

  // 6c. The customer's contract for one of their bookings, and signing it in the app.
  const clientBookingContractMatch = pathname.match(/^\/api\/client\/bookings\/([^/]+)\/contract$/);
  if (clientBookingContractMatch && req.method === 'GET') {
    const user = clientContext(req, res);
    if (!user) return;
    try {
      const contract = clientPortal.getContractForBooking(user, decodeURIComponent(clientBookingContractMatch[1]));
      return sendJson(res, 200, { success: true, data: contract });
    } catch (err) { return clientFailure(res, err); }
  }

  const clientContractSignMatch = pathname.match(/^\/api\/client\/contracts\/([^/]+)\/sign$/);
  if (clientContractSignMatch && req.method === 'POST') {
    const user = clientContext(req, res);
    if (!user) return;
    try {
      const body = await parseJsonBody(req);
      const contract = clientPortal.signContractAsClient(user, decodeURIComponent(clientContractSignMatch[1]), body || {});
      return sendJson(res, 200, { success: true, data: contract });
    } catch (err) { return clientFailure(res, err); }
  }

  // notifications for the customer portal, written by real events only
  if (pathname === '/api/client/notifications' && req.method === 'GET') {
    const user = clientContext(req, res);
    if (!user) return;
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      const unreadOnly = url.searchParams.get('unread') === '1';
      const rows = opsRepo.listUserNotifications(user.id, { unreadOnly, limit: 100 }).filter((n) => n.portal === 'customer');
      return sendJson(res, 200, { success: true, count: rows.length, summary: opsRepo.userNotificationSummary(user.id), data: rows });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err.message });
    }
  }

  const customerNotifReadMatch = pathname.match(/^\/api\/client\/notifications\/([^/]+)\/read$/);
  if (customerNotifReadMatch && req.method === 'POST') {
    const user = clientContext(req, res);
    if (!user) return;
    const row = opsRepo.markNotificationRead(decodeURIComponent(customerNotifReadMatch[1]), true);
    if (!row || row.recipient_user_id !== user.id) return sendJson(res, 404, { success: false, error: 'NOTIFICATION_NOT_FOUND' });
    return sendJson(res, 200, { success: true, data: row });
  }

  if (pathname === '/api/client/notifications/read-all' && req.method === 'POST') {
    const user = clientContext(req, res);
    if (!user) return;
    return sendJson(res, 200, { success: true, ...opsRepo.markAllUserNotificationsRead(user.id) });
  }

  if (pathname === '/api/client/bookings/preview' && req.method === 'POST') {
    const user = clientContext(req, res);
    if (!user) return;
    try {
      const body = await parseJsonBody(req);
      return sendJson(res, 200, { success: true, data: clientPortal.previewPlan(body) });
    } catch (err) { return clientFailure(res, err); }
  }

  if (pathname === '/api/client/bookings' && req.method === 'POST') {
    const user = clientContext(req, res);
    if (!user) return;
    try {
      const body = await parseJsonBody(req);
      return sendJson(res, 201, { success: true, data: clientPortal.createBooking(user, body) });
    } catch (err) { return clientFailure(res, err); }
  }

  if (pathname === '/api/client/payments' && req.method === 'GET') {
    const user = clientContext(req, res);
    if (!user) return;
    try {
      const data = clientPortal.listPayments(user);
      return sendJson(res, 200, { success: true, count: data.length, data });
    } catch (err) { return clientFailure(res, err); }
  }

  if (pathname === '/api/client/cancellations' && req.method === 'GET') {
    const user = clientContext(req, res);
    if (!user) return;
    try {
      const data = clientPortal.listCancellations(user);
      return sendJson(res, 200, { success: true, count: data.length, data });
    } catch (err) { return clientFailure(res, err); }
  }

  if (pathname === '/api/client/gateway-fees' && req.method === 'GET') {
    const user = clientContext(req, res);
    if (!user) return;
    const amount = Math.max(0, Math.round(Number(searchParams.get('amountPiastres') || 0)));
    return sendJson(res, 200, { success: true, data: clientPortal.listFees(amount) });
  }

  if (pathname.startsWith('/api/client/bookings/') && req.method === 'GET') {
    const user = clientContext(req, res);
    if (!user) return;
    const bookingId = pathname.replace('/api/client/bookings/', '').trim();
    try { return sendJson(res, 200, { success: true, data: clientPortal.getBooking(user, bookingId) }); }
    catch (err) { return clientFailure(res, err); }
  }

  if (pathname.startsWith('/api/client/bookings/') && pathname.endsWith('/pay') && req.method === 'POST') {
    const user = clientContext(req, res);
    if (!user) return;
    const bookingId = pathname.replace('/api/client/bookings/', '').replace('/pay', '').trim();
    try {
      const body = await parseJsonBody(req);
      return sendJson(res, 201, { success: true, data: clientPortal.paySchedule(user, bookingId, body) });
    } catch (err) { return clientFailure(res, err); }
  }

  if (pathname.startsWith('/api/client/bookings/') && pathname.endsWith('/cancel') && req.method === 'POST') {
    const user = clientContext(req, res);
    if (!user) return;
    const bookingId = pathname.replace('/api/client/bookings/', '').replace('/cancel', '').trim();
    try {
      const body = await parseJsonBody(req);
      return sendJson(res, 200, { success: true, data: clientPortal.requestCancellation(user, bookingId, body.reason) });
    } catch (err) { return clientFailure(res, err); }
  }

  if (pathname.startsWith('/api/client/payments/') && pathname.endsWith('/confirm') && req.method === 'POST') {
    const user = clientContext(req, res);
    if (!user) return;
    const paymentReference = pathname.replace('/api/client/payments/', '').replace('/confirm', '').trim();
    try {
      const body = await parseJsonBody(req);
      return sendJson(res, 200, { success: true, data: clientPortal.confirmPayment(user, paymentReference, body.outcome || 'success') });
    } catch (err) { return clientFailure(res, err); }
  }

  if (pathname.startsWith('/api/client/payments/') && req.method === 'GET') {
    const user = clientContext(req, res);
    if (!user) return;
    const paymentReference = pathname.replace('/api/client/payments/', '').trim();
    try { return sendJson(res, 200, { success: true, data: clientPortal.getPayment(user, paymentReference) }); }
    catch (err) { return clientFailure(res, err); }
  }

  // ==================== SALES & CALL CENTER CRM APIS ====================
  function requireSalesContext(req, res) {
    const user = getSessionUser(req);
    if (!user) {
      sendJson(res, 401, { success: false, error: 'AUTH_REQUIRED' });
      return null;
    }
    if (user.role !== 'sales_employee' && user.role !== 'sales_agent') {
      sendJson(res, 403, { success: false, error: 'FORBIDDEN_ROLE' });
      return null;
    }
    const employee = db.salesRepo.getEmployeeByUserId(user.id);
    if (!employee) {
      sendJson(res, 403, { success: false, error: 'EMPLOYEE_PROFILE_NOT_FOUND' });
      return null;
    }
    return { user, employee };
  }

  // --- the sales portal: everything scoped to the logged-in employee
  function salesFailure(res, err) {
    const status = err && err.status ? err.status : 500;
    return sendJson(res, status, { success: false, error: err.message, code: err.code || 'ERROR' });
  }

  // --- the employee's own requests: filed by the employee, decided by an admin
  if (pathname === '/api/sales/employee-requests' && req.method === 'GET') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      const rows = db.salesRepo.listMyEmployeeRequests(ctx.employee.id);
      return sendJson(res, 200, { success: true, count: rows.length, data: rows });
    } catch (err) { return salesFailure(res, err); }
  }

  if (pathname === '/api/sales/employee-requests' && req.method === 'POST') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    let body = {};
    try { body = (await parseJsonBody(req)) || {}; } catch (_) { body = {}; }
    try {
      // The employee is the session's employee. A body that names someone else is
      // ignored, not honoured: filing for another person is not this route's job.
      const row = db.salesRepo.createEmployeeRequest({
        employeeId: ctx.employee.id,
        kind: body.kind,
        titleAr: body.title_ar,
        titleEn: body.title_en || null
      });
      db.recordAuditLog({
        actorUserId: ctx.user.id, actorRole: ctx.user.role, action: 'EMPLOYEE_REQUEST_FILED',
        details: { request_id: row.id, employee_id: row.employee_id, kind: row.kind }
      });
      return sendJson(res, 201, { success: true, request: row });
    } catch (err) {
      if (err.code === 'KIND_INVALID') return sendJson(res, 400, { success: false, error: 'KIND_INVALID' });
      if (err.code === 'TITLE_REQUIRED') return sendJson(res, 400, { success: false, error: 'TITLE_REQUIRED' });
      return salesFailure(res, err);
    }
  }

  if (pathname === '/api/sales/portal/requests' && req.method === 'GET') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      const data = salesPortal.listRequests(ctx.user);
      return sendJson(res, 200, { success: true, count: data.length, data });
    } catch (err) { return salesFailure(res, err); }
  }

  if (pathname.startsWith('/api/sales/portal/requests/') && req.method === 'GET') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    const id = pathname.replace('/api/sales/portal/requests/', '').trim();
    try { return sendJson(res, 200, { success: true, data: salesPortal.getRequest(ctx.user, id) }); }
    catch (err) { return salesFailure(res, err); }
  }

  if (pathname === '/api/sales/portal/opportunities' && req.method === 'GET') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      const data = salesPortal.listOpportunities(ctx.user);
      return sendJson(res, 200, { success: true, count: data.length, data });
    } catch (err) { return salesFailure(res, err); }
  }

  if (pathname === '/api/sales/portal/leads' && req.method === 'GET') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      const data = salesPortal.listLeads(ctx.user);
      return sendJson(res, 200, { success: true, count: data.length, data });
    } catch (err) { return salesFailure(res, err); }
  }

  if (pathname === '/api/sales/portal/customers' && req.method === 'GET') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      const data = salesPortal.listCustomers(ctx.user);
      return sendJson(res, 200, { success: true, count: data.length, data });
    } catch (err) { return salesFailure(res, err); }
  }

  if (pathname === '/api/sales/portal/followups' && req.method === 'GET') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      const data = salesPortal.listFollowups(ctx.user);
      return sendJson(res, 200, { success: true, count: data.length, data });
    } catch (err) { return salesFailure(res, err); }
  }

  if (pathname === '/api/sales/portal/bookings' && req.method === 'GET') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      const data = salesPortal.listBookings(ctx.user);
      return sendJson(res, 200, { success: true, count: data.length, data });
    } catch (err) { return salesFailure(res, err); }
  }

  if (pathname.startsWith('/api/sales/portal/bookings/') && req.method === 'GET') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    const id = pathname.replace('/api/sales/portal/bookings/', '').trim();
    try { return sendJson(res, 200, { success: true, data: salesPortal.getBooking(ctx.user, id) }); }
    catch (err) { return salesFailure(res, err); }
  }

  if (pathname === '/api/sales/portal/accruals' && req.method === 'GET') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      const data = salesPortal.listAccruals(ctx.user);
      return sendJson(res, 200, { success: true, count: data.length, data });
    } catch (err) { return salesFailure(res, err); }
  }

  if (pathname === '/api/sales/portal/commission-term' && req.method === 'GET') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try { return sendJson(res, 200, { success: true, data: salesPortal.currentTerm(ctx.user) }); }
    catch (err) { return salesFailure(res, err); }
  }

  if (pathname === '/api/sales/portal/route' && req.method === 'POST') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      const body = await parseJsonBody(req);
      return sendJson(res, 201, { success: true, data: salesPortal.routeBooking(ctx.user, body) });
    } catch (err) { return salesFailure(res, err); }
  }

  if (pathname.startsWith('/api/sales/portal/accruals/') && pathname.endsWith('/condition') && req.method === 'POST') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    const bookingId = pathname.replace('/api/sales/portal/accruals/', '').replace('/condition', '').trim();
    try {
      const body = await parseJsonBody(req);
      return sendJson(res, 200, { success: true, data: salesPortal.markAccrualCondition(ctx.user, bookingId, body.condition) });
    } catch (err) { return salesFailure(res, err); }
  }

  if (pathname === '/api/sales/dashboard' && req.method === 'GET') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    const filters = {};
    for (const [k, v] of searchParams.entries()) {
      filters[k] = v;
    }
    const data = db.salesRepo.getDashboardData(ctx.employee, filters);
    return sendJson(res, 200, { success: true, ...data });
  }

  if (pathname === '/api/sales/work-session' && req.method === 'GET') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    return sendJson(res, 200, { success: true, workSession: db.salesRepo.getActiveWorkSession(ctx.employee.id) });
  }

  if (pathname === '/api/sales/work-session/start' && req.method === 'POST') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      const body = await parseJsonBody(req);
      const session = db.salesRepo.startWorkSession(ctx.employee.id, body.shiftType);
      return sendJson(res, 200, { success: true, workSession: session });
    } catch (err) {
      return sendJson(res, err.status || 400, {
        success: false,
        error: err.code || err.message,
        message: err.message,
        expected_kind: err.expected || null
      });
    }
  }

  if (pathname === '/api/sales/work-session/offline' && req.method === 'POST') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    const session = db.salesRepo.goOffline(ctx.employee.id);
    return sendJson(res, 200, { success: true, workSession: session });
  }

  if (pathname === '/api/sales/work-session/resume' && req.method === 'POST') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    const result = db.salesRepo.resumeWorkSession(ctx.employee.id);
    return sendJson(res, 200, { success: true, ...result });
  }

  if (pathname === '/api/sales/work-session/heartbeat' && req.method === 'POST') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    const session = db.salesRepo.heartbeatWorkSession(ctx.employee.id);
    return sendJson(res, 200, { success: true, workSession: session });
  }

  if (pathname === '/api/sales/work-session/stop' && req.method === 'POST') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      const body = await parseJsonBody(req);
      const result = db.salesRepo.stopWorkSession(ctx.employee.id, {
        emergency: Boolean(body.emergency),
        reason: body.reason || ''
      });
      if (!result.ok) {
        return sendJson(res, 400, { success: false, error: result.error });
      }
      return sendJson(res, 200, { success: true, workSession: result.session });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  // The employee's own availability flag: whether they are ready to receive a
  // request. The same definition the reassignment engine reads, so the screen
  // and the engine can never disagree.
  if (pathname === '/api/sales/availability' && req.method === 'GET') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      const availability = require('./repos/availabilityRepo');
      return sendJson(res, 200, { success: true, data: availability.read(ctx.user.id) });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: 'AVAILABILITY_READ_FAILED' });
    }
  }

  if (pathname === '/api/sales/availability' && req.method === 'POST') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      const availability = require('./repos/availabilityRepo');
      const body = await parseJsonBody(req);
      const data = availability.set(ctx.user.id, body && body.state, { actorUserId: ctx.user.id });
      return sendJson(res, 200, { success: true, data });
    } catch (err) {
      return sendJson(res, err.status || 400, { success: false, error: err.code || err.message });
    }
  }

  if (pathname === '/api/sales/work-session/break/start' && req.method === 'POST') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    // The owner's shift model has no break: six continuous hours from the start.
    return sendJson(res, 409, { success: false, error: 'SHIFT_HAS_NO_BREAK' });
    // eslint-disable-next-line no-unreachable
    const result = db.salesRepo.startBreak(ctx.employee.id);
    if (!result.ok) return sendJson(res, 400, { success: false, error: result.error });
    return sendJson(res, 200, { success: true, workSession: result.session });
  }

  if (pathname === '/api/sales/work-session/break/end' && req.method === 'POST') {
    {
      const ctx = requireSalesContext(req, res);
      if (!ctx) return;
      return sendJson(res, 409, { success: false, error: 'SHIFT_HAS_NO_BREAK' });
    }
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    const result = db.salesRepo.endBreak(ctx.employee.id);
    if (!result.ok) return sendJson(res, 400, { success: false, error: result.error });
    return sendJson(res, 200, { success: true, workSession: result.session });
  }

  const salesCustRequests = pathname.match(/^\/api\/sales\/customers\/([^/]+)\/requests$/);
  if (salesCustRequests && req.method === 'GET') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      return sendJson(res, 200, { success: true, data: db.salesRepo.listCustomerRequests(ctx.employee.id, decodeURIComponent(salesCustRequests[1])) });
    } catch (err) {
      return sendJson(res, err.message === 'CUSTOMER_NOT_FOUND' ? 404 : 400, { success: false, error: err.message });
    }
  }

  if (pathname === '/api/sales/calls' && req.method === 'POST') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      const body = await parseJsonBody(req);
      // request_ref is the field the desk sends; requestRef is what the repo reads.
      const call = db.salesRepo.recordCall(ctx.employee.id, Object.assign({}, body, {
        requestRef: body.requestRef !== undefined ? body.requestRef : body.request_ref
      }));
      return sendJson(res, 201, { success: true, call });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  if (pathname === '/api/sales/followups' && req.method === 'POST') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      const body = await parseJsonBody(req);
      if (!body.dueAt && !body.undated) return sendJson(res, 400, { success: false, error: 'DUE_AT_REQUIRED' });
      const followup = db.salesRepo.scheduleFollowup(ctx.employee.id, body);
      return sendJson(res, 201, { success: true, followup });
    } catch (err) {
      return sendJson(res, err.statusCode || 400, { success: false, error: err.message });
    }
  }

  if (pathname === '/api/sales/followups' && req.method === 'GET') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    const filters = {};
    for (const [k, v] of searchParams.entries()) filters[k] = v;
    const data = db.salesRepo.getFollowups(ctx.employee.id, filters);
    return sendJson(res, 200, { success: true, ...data });
  }

  if (pathname === '/api/sales/followups/bulk' && req.method === 'POST') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      const body = await parseJsonBody(req);
      const resBulk = db.salesRepo.bulkFollowups(ctx.employee.id, body);
      return sendJson(res, 200, { success: true, ...resBulk });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  const salesFupDetailMatch = pathname.match(/^\/api\/sales\/followups\/([^/]+)$/);
  if (salesFupDetailMatch && req.method === 'GET') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      const data = db.salesRepo.getFollowupDetails(ctx.employee.id, decodeURIComponent(salesFupDetailMatch[1]));
      return sendJson(res, 200, { success: true, ...data });
    } catch (err) {
      return sendJson(res, 404, { success: false, error: err.message });
    }
  }

  if (salesFupDetailMatch && req.method === 'PATCH') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      const body = await parseJsonBody(req);
      const followup = db.salesRepo.editFollowup(ctx.employee.id, decodeURIComponent(salesFupDetailMatch[1]), body);
      return sendJson(res, 200, { success: true, followup });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  const salesFupCancelMatch = pathname.match(/^\/api\/sales\/followups\/([^/]+)\/cancel$/);
  if (salesFupCancelMatch && req.method === 'POST') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      const body = await parseJsonBody(req);
      const followup = db.salesRepo.cancelFollowup(ctx.employee.id, decodeURIComponent(salesFupCancelMatch[1]), body.reason);
      return sendJson(res, 200, { success: true, followup });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  const salesFupCompleteMatch = pathname.match(/^\/api\/sales\/followups\/([^/]+)\/complete$/);
  if (salesFupCompleteMatch && req.method === 'PATCH') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      const body = await parseJsonBody(req).catch(() => ({}));
      const item = db.salesRepo.completeFollowup(ctx.employee.id, decodeURIComponent(salesFupCompleteMatch[1]), body);
      return sendJson(res, 200, { success: true, followup: item });
    } catch (err) {
      return sendJson(res, 404, { success: false, error: err.message });
    }
  }

  if (pathname === '/api/sales/saved-filters' && req.method === 'POST') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      const body = await parseJsonBody(req);
      const filter = db.salesRepo.saveFilter(ctx.employee.id, body);
      return sendJson(res, 201, { success: true, filter });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  const salesSavedFltDelMatch = pathname.match(/^\/api\/sales\/saved-filters\/([^/]+)$/);
  if (salesSavedFltDelMatch && req.method === 'DELETE') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    db.salesRepo.deleteSavedFilter(ctx.employee.id, decodeURIComponent(salesSavedFltDelMatch[1]));
    return sendJson(res, 200, { success: true });
  }

  const salesFupOverdueMatch = pathname.match(/^\/api\/sales\/followups\/([^/]+)\/overdue$/);
  if (salesFupOverdueMatch && req.method === 'PATCH') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      const body = await parseJsonBody(req);
      const item = db.salesRepo.processOverdueFollowup(ctx.employee.id, decodeURIComponent(salesFupOverdueMatch[1]), body.delayReason);
      return sendJson(res, 200, { success: true, followup: item });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  if (pathname === '/api/sales/customers' && req.method === 'GET') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    const filters = {};
    for (const [k, v] of searchParams.entries()) filters[k] = v;
    const data = db.salesRepo.getCustomers(ctx.employee.id, filters);
    return sendJson(res, 200, { success: true, ...data });
  }

  // The requests a sales customer can be talking about. The call form's picker
  // reads this: a customer is matched to requests through the phone number they
  // share with a person row, and a customer with no phone is told so plainly
  // rather than shown an empty list with no reason.
  const salesCustReq = pathname.match(/^\/api\/sales\/customers\/([^/]+)\/requests$/);
  if (salesCustReq && req.method === 'GET') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      const custId = decodeURIComponent(salesCustReq[1]);
      const row = db.prepare('SELECT id, owner_employee_id, phone FROM sales_customers WHERE id = ?').get(custId);
      if (!row || row.owner_employee_id !== ctx.employee.id) {
        return sendJson(res, 404, { success: false, error: 'CUSTOMER_NOT_FOUND' });
      }
      const phone = String(row.phone || '').trim();
      if (!phone) return sendJson(res, 200, { success: true, data: { items: [], reason: 'customer_has_no_phone' } });
      const items = db.prepare(`
        SELECT r.id, r.reference, r.status, r.created_at
          FROM requests r JOIN persons p ON p.id = r.person_id
         WHERE p.phone = ?
         ORDER BY r.created_at DESC
         LIMIT 50
      `).all(phone).map((r) => ({
        id: r.id,
        reference: r.reference,
        status: r.status,
        open: !['booked', 'completed', 'lost', 'cancelled'].includes(r.status)
      }));
      return sendJson(res, 200, { success: true, data: { items, reason: items.length ? null : 'customer_has_no_requests' } });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: 'CUSTOMER_REQUESTS_FAILED' });
    }
  }

  if (pathname === '/api/sales/customers/bulk' && req.method === 'POST') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      const body = await parseJsonBody(req);
      const result = db.salesRepo.bulkUpdateCustomers(ctx.employee.id, body);
      return sendJson(res, 200, { success: true, ...result });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  const salesCustDetailMatch = pathname.match(/^\/api\/sales\/customers\/([^/]+)$/);
  if (salesCustDetailMatch && req.method === 'GET') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      const data = db.salesRepo.getCustomerDetails(ctx.employee.id, decodeURIComponent(salesCustDetailMatch[1]));
      return sendJson(res, 200, { success: true, ...data });
    } catch (err) {
      return sendJson(res, 404, { success: false, error: err.message });
    }
  }

  const salesCustCommentMatch = pathname.match(/^\/api\/sales\/customers\/([^/]+)\/comments$/);
  if (salesCustCommentMatch && req.method === 'POST') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      const body = await parseJsonBody(req);
      const comment = db.salesRepo.addCustomerComment(ctx.employee, decodeURIComponent(salesCustCommentMatch[1]), body.comment);
      return sendJson(res, 201, { success: true, comment });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  const salesCustEditMatch = pathname.match(/^\/api\/sales\/customers\/([^/]+)\/edit$/);
  if (salesCustEditMatch && req.method === 'PATCH') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      const body = await parseJsonBody(req);
      const customer = db.salesRepo.editCustomerInfo(ctx.employee.id, decodeURIComponent(salesCustEditMatch[1]), body);
      return sendJson(res, 200, { success: true, customer });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  const salesCustCancelMatch = pathname.match(/^\/api\/sales\/customers\/([^/]+)\/cancel$/);
  if (salesCustCancelMatch && req.method === 'POST') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try { uiVisibilityRepo.requireCapability(ctx.user, 'sales.customers.cancel'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    try {
      const body = await parseJsonBody(req);
      const customer = db.salesRepo.cancelCustomer(ctx.employee.id, decodeURIComponent(salesCustCancelMatch[1]), body);
      return sendJson(res, 200, { success: true, customer });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  if (pathname === '/api/sales/lead-requests' && req.method === 'GET') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    return sendJson(res, 200, { success: true, items: db.salesRepo.getLeadRequests(ctx.employee.id) });
  }

  if (pathname === '/api/sales/lead-requests' && req.method === 'POST') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      const body = await parseJsonBody(req);
      const request = db.salesRepo.submitLeadRequest(ctx.employee, body);
      return sendJson(res, 201, { success: true, request });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  if (pathname === '/api/sales/customers' && req.method === 'POST') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      const body = await parseJsonBody(req);
      const customer = db.salesRepo.createCustomer(ctx.employee.id, body);
      return sendJson(res, 201, { success: true, customer });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  const salesCustPatchMatch = pathname.match(/^\/api\/sales\/customers\/([^/]+)$/);
  if (salesCustPatchMatch && req.method === 'PATCH') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      const body = await parseJsonBody(req);
      const customer = db.salesRepo.updateCustomerStage(ctx.employee.id, decodeURIComponent(salesCustPatchMatch[1]), body.stage);
      return sendJson(res, 200, { success: true, customer });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  if (pathname === '/api/sales/companies' && req.method === 'GET') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    const q = searchParams.get('q') || '';
    const category = searchParams.get('category') || '';
    const companyId = searchParams.get('companyId') || '';
    const sort = searchParams.get('sort') || 'conversion';
    const favoritesOnly = searchParams.get('favoritesOnly') === '1';
    return sendJson(res, 200, {
      success: true,
      ...db.salesRepo.getCompaniesAndPrograms({ employeeId: ctx.employee.id, q, category, companyId, sort, favoritesOnly })
    });
  }

  if (pathname === '/api/sales/companies/sync-history' && req.method === 'GET') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    const companyId = searchParams.get('companyId') || '';
    // connected is false because there is no partner integration in the platform: no
    // credentials, no endpoint, no run. The page reads it instead of guessing.
    return sendJson(res, 200, {
      success: true,
      connected: false,
      items: db.salesRepo.getCompanySyncHistory(companyId)
    });
  }

  if (pathname === '/api/sales/programs/smart-search' && req.method === 'POST') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      const body = await parseJsonBody(req);
      return sendJson(res, 200, { success: true, ...db.salesRepo.smartSearchPrograms(ctx.employee.id, body || {}) });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  if (pathname === '/api/sales/programs/recent' && req.method === 'GET') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    return sendJson(res, 200, { success: true, items: db.salesRepo.getRecentPrograms(ctx.employee.id) });
  }

  if (pathname === '/api/sales/programs/recent' && req.method === 'POST') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      const body = await parseJsonBody(req);
      return sendJson(res, 200, { success: true, result: db.salesRepo.recordRecentProgram(ctx.employee.id, body.programId, body.contextType) });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  if (pathname === '/api/sales/programs/favorites/toggle' && req.method === 'POST') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      const body = await parseJsonBody(req);
      return sendJson(res, 200, { success: true, ...db.salesRepo.toggleFavorite(ctx.employee.id, body.programId) });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  if (pathname === '/api/sales/programs/pin/toggle' && req.method === 'POST') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      const body = await parseJsonBody(req);
      return sendJson(res, 200, { success: true, ...db.salesRepo.togglePin(ctx.employee.id, body.itemType, body.itemId) });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  if (pathname === '/api/sales/programs/scripts' && req.method === 'POST') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      const body = await parseJsonBody(req);
      return sendJson(res, 201, { success: true, script: db.salesRepo.saveSalesScript(ctx.employee.id, body) });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  const salesScriptDelMatch = pathname.match(/^\/api\/sales\/programs\/scripts\/([^/]+)$/);
  if (salesScriptDelMatch && req.method === 'DELETE') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    db.salesRepo.deleteSalesScript(ctx.employee.id, decodeURIComponent(salesScriptDelMatch[1]));
    return sendJson(res, 200, { success: true });
  }

  if (pathname === '/api/sales/programs/error-reports' && req.method === 'GET') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    return sendJson(res, 200, { success: true, items: db.salesRepo.getErrorReports(ctx.employee.id) });
  }

  if (pathname === '/api/sales/programs/error-reports' && req.method === 'POST') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      const body = await parseJsonBody(req);
      return sendJson(res, 201, { success: true, report: db.salesRepo.submitErrorReport(ctx.employee.id, body) });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  if (pathname === '/api/sales/programs/recommend' && req.method === 'POST') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      const body = await parseJsonBody(req);
      return sendJson(res, 201, { success: true, recommendation: db.salesRepo.recordRecommendation(ctx.employee.id, body) });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  if (pathname === '/api/sales/programs/changelog' && req.method === 'GET') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    const programId = searchParams.get('programId') || '';
    const companyId = searchParams.get('companyId') || '';
    return sendJson(res, 200, { success: true, items: db.salesRepo.getProgramChangelog({ programId, companyId }) });
  }

  if (pathname === '/api/sales/programs/changelog/simulate' && req.method === 'POST') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      const body = await parseJsonBody(req);
      return sendJson(res, 201, { success: true, ...db.salesRepo.simulateProgramChangeImpact(ctx.employee.id, body) });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  const salesProgMatch = pathname.match(/^\/api\/sales\/programs\/([^/]+)$/);
  if (salesProgMatch && req.method === 'GET') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    const program = db.salesRepo.getProgramById(decodeURIComponent(salesProgMatch[1]), ctx.employee.id);
    if (!program) return sendJson(res, 404, { success: false, error: 'PROGRAM_NOT_FOUND' });
    return sendJson(res, 200, { success: true, program });
  }

  if (pathname === '/api/sales/profile' && req.method === 'GET') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    const highlightPeriod = searchParams.get('highlightPeriod') || 'this_month';
    return sendJson(res, 200, { success: true, ...db.salesRepo.getProfileData(ctx.employee, { highlightPeriod }) });
  }

  if (pathname === '/api/sales/profile/contact' && req.method === 'PATCH') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      const body = await parseJsonBody(req);
      const employee = db.salesRepo.updateProfileContact(ctx.employee.id, body || {});
      return sendJson(res, 200, { success: true, employee });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  if (pathname === '/api/sales/profile/permission-requests' && req.method === 'POST') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try { uiVisibilityRepo.requireCapability(ctx.user, 'sales.permission_requests.create'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    try {
      const body = await parseJsonBody(req);
      const request = db.salesRepo.submitPermissionRequest(ctx.employee.id, body || {});
      return sendJson(res, 201, { success: true, request });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  if (pathname === '/api/sales/profile/celebrate' && req.method === 'POST') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      const body = await parseJsonBody(req);
      return sendJson(res, 200, { success: true, ...db.salesRepo.markCelebratedAchievements(ctx.employee.id, body.keys || []) });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  if (pathname === '/api/sales/profile/sessions/terminate-others' && req.method === 'POST') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      const authHeader = req.headers['authorization'] || '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.substring(7).trim() : '';
      return sendJson(res, 200, { success: true, ...db.salesRepo.terminateOtherSessions(ctx.user.id, token, ctx.employee.id) });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  if (pathname === '/api/sales/fun-corner/submit' && req.method === 'POST') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      const body = await parseJsonBody(req);
      const result = db.salesRepo.submitFunActivity(ctx.employee.id, body);
      return sendJson(res, 200, { success: true, result });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  if (pathname === '/api/sales/notifications' && req.method === 'GET') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    return sendJson(res, 200, { success: true, items: db.salesRepo.getNotifications(ctx.employee.id) });
  }

  const salesNotifReadMatch = pathname.match(/^\/api\/sales\/notifications\/([^/]+)\/read$/);
  if (salesNotifReadMatch && req.method === 'PATCH') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    const notifId = decodeURIComponent(salesNotifReadMatch[1]);
    if (!db.salesRepo.notificationExists(ctx.employee.id, notifId)) {
      return sendJson(res, 404, { success: false, error: 'NOT_FOUND' });
    }
    db.salesRepo.markNotificationRead(ctx.employee.id, notifId);
    return sendJson(res, 200, { success: true });
  }

  const salesNotifDelMatch = pathname.match(/^\/api\/sales\/notifications\/([^/]+)$/);
  if (salesNotifDelMatch && req.method === 'DELETE') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    const notifId = decodeURIComponent(salesNotifDelMatch[1]);
    if (!db.salesRepo.notificationExists(ctx.employee.id, notifId)) {
      return sendJson(res, 404, { success: false, error: 'NOT_FOUND' });
    }
    db.salesRepo.deleteNotification(ctx.employee.id, notifId);
    return sendJson(res, 200, { success: true });
  }

  if (pathname === '/api/sales/activity' && req.method === 'GET') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    return sendJson(res, 200, { success: true, items: db.salesRepo.getActivity(ctx.employee.id) });
  }

  // ==================== ACCOUNTS EMPLOYEE WORKSPACE APIS (PROTECTED) ====================
  function requireAccountsContext(req, res) {
    const user = getSessionUser(req);
    if (!user) {
      sendJson(res, 401, { success: false, error: 'AUTH_REQUIRED' });
      return null;
    }
    if (!['accounts_employee', 'accountant', 'admin', 'super_admin'].includes(user.role) || (user.status || 'active') !== 'active') {
      sendJson(res, 403, { success: false, error: 'FORBIDDEN_ROLE' });
      return null;
    }
    return user;
  }


  // notifications for the accounts portal, written by real events only
  if (pathname === '/api/accounts/notifications' && req.method === 'GET') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      const unreadOnly = url.searchParams.get('unread') === '1';
      const rows = opsRepo.listUserNotifications(user.id, { unreadOnly, limit: 100 }).filter((n) => n.portal === 'accounts');
      return sendJson(res, 200, { success: true, count: rows.length, summary: opsRepo.userNotificationSummary(user.id), task_counts: accountsPortal.taskCounters(user), data: rows });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err.message });
    }
  }

  // The desk's activity feed. Every row is an activity_events row: the table is
  // written when a payment is verified, a refund prepared, a settlement approved.
  // Nothing on the dashboard's feed comes from anywhere else.
  if (pathname === '/api/accounts/portal/activity' && req.method === 'GET') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      const asked = parseInt(url.searchParams.get('limit') || '50', 10);
      const limit = Math.min(200, Math.max(1, Number.isFinite(asked) ? asked : 50));
      const rows = opsRepo.listActivityWithActor({ limit });
      return sendJson(res, 200, { success: true, count: rows.length, rows });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: 'ACTIVITY_READ_FAILED' });
    }
  }

  // The desk's test-notification button. It writes a real row through the same
  // path every other notification takes, so what it produces is a row in the
  // notifications table and nothing else; the page then reads it back.
  if (pathname === '/api/accounts/notifications' && req.method === 'POST') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      const body = await parseJsonBody(req);
      const row = opsRepo.notifyUser({
        recipientUserId: user.id,
        portal: 'accounts',
        category: 'test',
        titleAr: 'إشعار تجريبي من شاشة الحسابات',
        titleEn: 'Test notification from the accounts desk',
        bodyAr: (body && body.note) || 'صف حقيقي في جدول الإشعارات، مكتوب من الزر ده.',
        bodyEn: (body && body.note_en) || 'A real row in the notifications table, written by this button.',
        priority: 'normal'
      });
      return sendJson(res, 201, { success: true, data: row });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err.message });
    }
  }

  const accountsNotifReadMatch = pathname.match(/^\/api\/accounts\/notifications\/([^/]+)\/read$/);
  if (accountsNotifReadMatch && req.method === 'POST') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    const row = opsRepo.markNotificationRead(decodeURIComponent(accountsNotifReadMatch[1]), true);
    if (!row || row.recipient_user_id !== user.id) return sendJson(res, 404, { success: false, error: 'NOTIFICATION_NOT_FOUND' });
    return sendJson(res, 200, { success: true, data: row });
  }

  if (pathname === '/api/accounts/notifications/read-all' && req.method === 'POST') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    return sendJson(res, 200, { success: true, ...opsRepo.markAllUserNotificationsRead(user.id) });
  }

  // One notice marked read, by the person it was sent to. The row is checked
  // against the session before it is written, so an id from another desk's feed
  // changes nothing and says so.
  if (/^\/api\/accounts\/notifications\/[^/]+\/read$/.test(pathname) && req.method === 'POST') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    const id = decodeURIComponent(pathname.split('/')[4] || '');
    const row = opsRepo.getNotification(id);
    if (!row || row.recipient_user_id !== user.id) {
      return sendJson(res, 404, { success: false, error: 'NOTIFICATION_NOT_FOUND' });
    }
    return sendJson(res, 200, { success: true, data: opsRepo.markNotificationRead(id, true) });
  }

  // --- the accounts task list: rows, one task, create, edit, status --------
  if (pathname === '/api/accounts/tasks' && req.method === 'GET') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try { return sendJson(res, 200, { success: true, count: accountsPortal.listTasksForDesk(user).length, data: accountsPortal.listTasksForDesk(user) }); }
    catch (err) { return accountsFailure(res, err); }
  }

  if (pathname === '/api/accounts/tasks' && req.method === 'POST') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      const body = await parseJsonBody(req);
      return sendJson(res, 201, { success: true, data: accountsPortal.createTaskForDesk(user, body || {}) });
    } catch (err) { return accountsFailure(res, err); }
  }

  if (pathname === '/api/accounts/tasks/assignees' && req.method === 'GET') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try { return sendJson(res, 200, { success: true, data: accountsPortal.taskAssignees(user) }); }
    catch (err) { return accountsFailure(res, err); }
  }

  const accTaskStatusMatch = pathname.match(/^\/api\/accounts\/tasks\/([^/]+)\/status$/);
  if (accTaskStatusMatch && req.method === 'POST') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      const body = await parseJsonBody(req);
      return sendJson(res, 200, { success: true, data: accountsPortal.setTaskStatusForDesk(user, decodeURIComponent(accTaskStatusMatch[1]), (body || {}).status, (body || {}).note) });
    } catch (err) { return accountsFailure(res, err); }
  }

  const accTaskMatch = pathname.match(/^\/api\/accounts\/tasks\/([^/]+)$/);
  if (accTaskMatch && req.method === 'GET') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try { return sendJson(res, 200, { success: true, data: accountsPortal.getTaskForDesk(user, decodeURIComponent(accTaskMatch[1])) }); }
    catch (err) { return accountsFailure(res, err); }
  }

  if (accTaskMatch && req.method === 'PATCH') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      const body = await parseJsonBody(req);
      return sendJson(res, 200, { success: true, data: accountsPortal.updateTaskForDesk(user, decodeURIComponent(accTaskMatch[1]), body || {}) });
    } catch (err) { return accountsFailure(res, err); }
  }

  if (pathname === '/api/admin/company-risk-ratings' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { return sendJson(res, 200, { success: true, ratings: db.getCompanyRiskRatings() }); }
    catch (err) { return sendJson(res, 500, { success: false, error: err.message }); }
  }

  if (pathname === '/api/admin/company-risk-ratings/recompute' && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const body = await parseJsonBody(req);
      const days = Number(body && body.windowDays) || 30;
      return sendJson(res, 200, { success: true, ratings: db.recomputeCompanyRiskRatings({ windowDays: days }) });
    } catch (err) { return sendJson(res, 500, { success: false, error: err.message }); }
  }

  if (pathname === '/api/admin/security-signals' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const days = parseInt(searchParams.get('days') || '30', 10);
      const companyId = searchParams.get('company_id') || null;
      return sendJson(res, 200, { success: true, ...db.getSecuritySignals({ days, companyId }) });
    } catch (err) { return sendJson(res, 500, { success: false, error: err.message }); }
  }

  const dataUpdateDecision = pathname.match(/^\/api\/admin\/companies\/data-update-requests\/([^/]+)\/decision$/);
  if (dataUpdateDecision && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const body = await parseJsonBody(req);
      const row = db.decideCompanyDataUpdateRequest(decodeURIComponent(dataUpdateDecision[1]), String((body && body.decision) || ''), adminUser);
      return sendJson(res, 200, { success: true, request: row });
    } catch (err) {
      const code = err.message === 'REQUEST_NOT_FOUND' ? 404 : (err.message === 'ALREADY_DECIDED' || err.message === 'INVALID_DECISION') ? 409 : 400;
      return sendJson(res, code, { success: false, error: err.message });
    }
  }

  // The partner-hub overview shows platform activity to a pending applicant, so
  // the route only needs a signed-in session, not an admin role.
  if (pathname === '/api/network-stats' && req.method === 'GET') {
    const user = getSessionUser(req);
    if (!user) return sendJson(res, 401, { success: false, error: 'AUTH_REQUIRED', message: 'Authentication required' });
    try { return sendJson(res, 200, { success: true, stats: db.getNetworkStats() }); }
    catch (err) { return sendJson(res, 500, { success: false, error: 'NETWORK_STATS_FAILED', message: err.message }); }
  }

  if (pathname === '/api/admin/control-center/insights' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { return sendJson(res, 200, { success: true, ...db.getControlCenter({}) }); }
    catch (err) { return sendJson(res, 500, { success: false, error: 'CONTROL_CENTER_FAILED', message: err.message }); }
  }

  if (pathname === '/api/admin/companies/search' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const term = searchParams.get('q') || '';
      return sendJson(res, 200, { success: true, hits: db.searchCompanies(term, {}) });
    } catch (err) { return sendJson(res, 500, { success: false, error: 'SEARCH_FAILED', message: err.message }); }
  }

  if (pathname === '/api/admin/sales-command/cases' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const companyCasesRepo = require('./repos/companyCasesRepo');
      const severity = searchParams.get('severity') || null;
      return sendJson(res, 200, {
        success: true,
        cases: companyCasesRepo.listOpenCases({ severity }),
        assignees: companyCasesRepo.listAssignableAdmins()
      });
    } catch (err) { return sendJson(res, 500, { success: false, error: 'CASES_READ_FAILED', message: err.message }); }
  }

  const caseEscalateRoute = pathname.match(/^\/api\/admin\/company-cases\/([^/]+)\/escalate$/);
  if (caseEscalateRoute && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const companyCasesRepo = require('./repos/companyCasesRepo');
      const body = await parseJsonBody(req);
      const out = companyCasesRepo.escalate({
        id: decodeURIComponent(caseEscalateRoute[1]),
        actorUserId: adminUser.id,
        note: body.note ? String(body.note).slice(0, 500) : null
      });
      if (out.error === 'CASE_NOT_FOUND') return sendJson(res, 404, { success: false, error: 'CASE_NOT_FOUND' });
      if (out.error === 'CASE_CLOSED') return sendJson(res, 409, { success: false, error: 'CASE_CLOSED' });
      return sendJson(res, 200, { success: true, case: out.case, changed: out.changed });
    } catch (err) { return sendJson(res, 400, { success: false, error: 'CASE_ESCALATE_FAILED', message: err.message }); }
  }

  const caseAssignRoute = pathname.match(/^\/api\/admin\/company-cases\/([^/]+)\/assign$/);
  if (caseAssignRoute && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const companyCasesRepo = require('./repos/companyCasesRepo');
      const body = await parseJsonBody(req);
      const out = companyCasesRepo.assign({
        id: decodeURIComponent(caseAssignRoute[1]),
        userId: String(body.user_id || ''),
        actorUserId: adminUser.id,
        note: body.note ? String(body.note).slice(0, 500) : null
      });
      if (out.error === 'CASE_NOT_FOUND') return sendJson(res, 404, { success: false, error: 'CASE_NOT_FOUND' });
      if (out.error === 'UNKNOWN_ASSIGNEE') return sendJson(res, 400, { success: false, error: 'UNKNOWN_ASSIGNEE' });
      return sendJson(res, 200, { success: true, case: out.case, changed: out.changed });
    } catch (err) { return sendJson(res, 400, { success: false, error: 'CASE_ASSIGN_FAILED', message: err.message }); }
  }

  const caseStatusRoute = pathname.match(/^\/api\/admin\/company-cases\/([^/]+)\/status$/);
  if (caseStatusRoute && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const companyCasesRepo = require('./repos/companyCasesRepo');
      const body = await parseJsonBody(req);
      const out = companyCasesRepo.setStatus({
        id: decodeURIComponent(caseStatusRoute[1]),
        status: String(body.status || ''),
        actorUserId: adminUser.id,
        note: body.note ? String(body.note).slice(0, 500) : null
      });
      if (out.error === 'CASE_NOT_FOUND') return sendJson(res, 404, { success: false, error: 'CASE_NOT_FOUND' });
      if (out.error === 'INVALID_STATUS') return sendJson(res, 400, { success: false, error: 'INVALID_STATUS' });
      return sendJson(res, 200, { success: true, case: out.case, changed: out.changed });
    } catch (err) { return sendJson(res, 400, { success: false, error: 'CASE_STATUS_FAILED', message: err.message }); }
  }

  if (pathname === '/api/admin/companies/governance' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const limit = parseInt(searchParams.get('activity_limit') || '100', 10);
      return sendJson(res, 200, { success: true, ...db.getCompaniesGovernance({ activityLimit: Math.min(500, Math.max(1, limit)) }) });
    } catch (err) { return sendJson(res, 500, { success: false, error: 'GOVERNANCE_READ_FAILED', message: err.message }); }
  }

  const adminTaskComplete = pathname.match(/^\/api\/admin\/admin-tasks\/([^/]+)\/complete$/);
  if (adminTaskComplete && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const opsRepo = require('./repos/opsRepo');
      const task = opsRepo.updateTaskStatus(decodeURIComponent(adminTaskComplete[1]), 'completed', { actorUserId: adminUser.id });
      if (!task) return sendJson(res, 404, { success: false, error: 'TASK_NOT_FOUND' });
      return sendJson(res, 200, { success: true, task });
    } catch (err) { return sendJson(res, 400, { success: false, error: err.message }); }
  }

  if (pathname === '/api/admin/companies/branches-docs' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { return sendJson(res, 200, { success: true, ...db.getCompanyBranchesDocs() }); }
    catch (err) { return sendJson(res, 500, { success: false, error: 'BRANCHES_DOCS_FAILED', message: err.message }); }
  }

  if (pathname === '/api/admin/companies/dashboard' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { return sendJson(res, 200, { success: true, ...db.getCompaniesDashboard({}) }); }
    catch (err) { return sendJson(res, 500, { success: false, error: 'COMPANIES_DASHBOARD_FAILED', message: err.message }); }
  }

  if (pathname === '/api/admin/companies/data-completeness' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { return sendJson(res, 200, { success: true, ...db.getCompanyDataCompleteness() }); }
    catch (err) { return sendJson(res, 500, { success: false, error: err.message }); }
  }

  if (pathname === '/api/admin/departments' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { return sendJson(res, 200, { success: true, departments: db.getDepartments() }); }
    catch (err) { return sendJson(res, 500, { success: false, error: err.message }); }
  }

  if (pathname === '/api/admin/sod-rules' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { return sendJson(res, 200, { success: true, rules: db.getSodRules() }); }
    catch (err) { return sendJson(res, 500, { success: false, error: err.message }); }
  }

  if (pathname === '/api/admin/saved-reports' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { return sendJson(res, 200, { success: true, reports: db.getSavedReports() }); }
    catch (err) { return sendJson(res, 500, { success: false, error: err.message }); }
  }

  if (pathname === '/api/admin/delegations' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { return sendJson(res, 200, { success: true, delegations: db.getDelegations() }); }
    catch (err) { return sendJson(res, 500, { success: false, error: err.message }); }
  }

  const delegationRevokeMatch = pathname.match(/^\/api\/admin\/delegations\/([^/]+)\/revoke$/);
  if (delegationRevokeMatch && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'permissions.revoke'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    try {
      const body = await parseJsonBody(req);
      const out = db.revokeDelegation(decodeURIComponent(delegationRevokeMatch[1]), {
        actorUserId: adminUser.id,
        reason: body && typeof body.reason === 'string' ? body.reason.slice(0, 300) : null
      });
      if (out.error === 'DELEGATION_NOT_FOUND') return sendJson(res, 404, { success: false, error: out.error });
      if (out.error === 'DELEGATION_NOT_ACTIVE') return sendJson(res, 409, { success: false, error: out.error, status: out.status });
      return sendJson(res, 200, { success: true, data: out });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: 'DELEGATION_REVOKE_FAILED' });
    }
  }

  if (pathname === '/api/admin/admin-tasks' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { return sendJson(res, 200, { success: true, tasks: db.getAdminTasks() }); }
    catch (err) { return sendJson(res, 500, { success: false, error: err.message }); }
  }

  if (pathname === '/api/admin/attention-queue' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      return sendJson(res, 200, { success: true, items: db.getAttentionQueue(), counts: db.getGovernanceCounts() });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err.message });
    }
  }

  if (pathname === '/api/admin/company-quality' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    return sendJson(res, 200, { success: true, scores: db.getCompanyQualityScores() });
  }

  if (pathname === '/api/admin/employee-scores' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    return sendJson(res, 200, { success: true, scores: db.getEmployeeScores() });
  }

  if (pathname === '/api/admin/employee-evaluations' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    const userId = searchParams.get('user_id') || null;
    return sendJson(res, 200, { success: true, evaluations: db.getEmployeeEvaluations({ userId, limit: 200 }) });
  }

  if (pathname === '/api/admin/development-plans' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    const userId = searchParams.get('user_id') || null;
    return sendJson(res, 200, { success: true, plans: db.getDevelopmentPlans({ userId, limit: 200 }) });
  }

  // Bulk import batches: the run, its rejected lines, and the commit. The counts
  // are checked against the file in the repo, so a batch can never claim more
  // rows than it had.
  if (pathname === '/api/admin/import-batches' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    const imports = require('./repos/importsRepo');
    const url = new URL(req.url, 'http://127.0.0.1');
    const id = url.searchParams.get('id');
    if (id) {
      const batch = imports.getBatch(id);
      if (!batch) return sendJson(res, 404, { success: false, error: 'BATCH_NOT_FOUND' });
      return sendJson(res, 200, { success: true, batch, errors: imports.listErrors(id) });
    }
    return sendJson(res, 200, { success: true, batches: imports.listBatches() });
  }

  if (pathname === '/api/admin/import-batches' && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'imports.batches'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    const imports = require('./repos/importsRepo');
    try {
      const body = await parseJsonBody(req);
      const batch = imports.createBatch({ fileName: body.file_name || body.fileName, totalRows: body.total_rows, createdByUserId: adminUser.id });
      return sendJson(res, 201, { success: true, batch });
    } catch (err) { return sendJson(res, 400, { success: false, error: err.code || err.message }); }
  }

  const importErrorMatch = pathname.match(/^\/api\/admin\/import-batches\/([^/]+)\/errors$/);
  if (importErrorMatch && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'imports.batches'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    const imports = require('./repos/importsRepo');
    try {
      const body = await parseJsonBody(req);
      const batch = imports.addError({
        batchId: decodeURIComponent(importErrorMatch[1]), rowNumber: body.row_number,
        columnName: body.column_name || null, message: body.message, rawLine: body.raw_line || null
      });
      return sendJson(res, 201, { success: true, batch });
    } catch (err) {
      const code = err.code || err.message;
      return sendJson(res, code === 'BATCH_NOT_FOUND' ? 404 : (code === 'BATCH_ALREADY_COMMITTED' ? 409 : 400), { success: false, error: code });
    }
  }

  const importValidateMatch = pathname.match(/^\/api\/admin\/import-batches\/([^/]+)\/validate$/);
  if (importValidateMatch && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'imports.batches'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    const imports = require('./repos/importsRepo');
    try {
      const body = await parseJsonBody(req);
      const batch = imports.validateBatch(decodeURIComponent(importValidateMatch[1]), {
        validRows: body.valid_rows, duplicateRows: body.duplicate_rows
      });
      return sendJson(res, 200, { success: true, batch });
    } catch (err) {
      const code = err.code || err.message;
      const status = code === 'BATCH_NOT_FOUND' ? 404 : (code === 'BATCH_NOT_DRAFT' || code === 'BATCH_COUNTS_EXCEED_TOTAL' ? 409 : 400);
      return sendJson(res, status, { success: false, error: code, total_rows: err.total_rows, counted: err.counted });
    }
  }

  const importCommitMatch = pathname.match(/^\/api\/admin\/import-batches\/([^/]+)\/commit$/);
  if (importCommitMatch && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'imports.batches'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    const imports = require('./repos/importsRepo');
    try {
      const batch = imports.commitBatch(decodeURIComponent(importCommitMatch[1]));
      try {
        require('./repos/opsRepo').recordActivity({
          actorUserId: adminUser.id, entityType: 'import_batch', entityId: batch.id,
          action: 'import_committed', description: 'Import committed: ' + batch.reference + ' (' + batch.valid_rows + ' valid)'
        });
      } catch (_) {}
      return sendJson(res, 200, { success: true, batch });
    } catch (err) {
      const code = err.code || err.message;
      return sendJson(res, code === 'BATCH_NOT_FOUND' ? 404 : 409, { success: false, error: code, status: err.status || null });
    }
  }

  // Invitations: the row the create-account page writes instead of inventing an
  // account, and the acceptance that names the user it created.
  // Live sessions and the one-session revoke. Sabry's rule: remote logout ends
  // only the session the admin selects, and the account stays signed in on its
  // other devices, which is what deleting one row does.
  if (pathname === '/api/admin/sessions' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    const sessions = require('./repos/sessionsRepo');
    return sendJson(res, 200, { success: true, sessions: sessions.listSessions() });
  }

  // Every session of one account. The most destructive control on that page, so it
  // is its own route, it names the account in the audit row, and it reports how
  // many sessions it ended.
  if (pathname === '/api/admin/sessions/revoke-all' && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    // Sabry's rule: only the Super Admin ends another account's sessions. A regular
    // administrator is refused here and keeps every other admin route it holds.
    if (adminUser.role !== 'super_admin') return sendJson(res, 403, { success: false, error: 'SUPER_ADMIN_REQUIRED', message: 'Only the Super Admin may end another account\'s sessions.' });
    try { uiVisibilityRepo.requireCapability(adminUser, 'sessions.revoke'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    const sessions = require('./repos/sessionsRepo');
    try {
      const body = await parseJsonBody(req);
      const out = sessions.revokeAllFor(body && (body.user_id || body.userId));
      db.recordAuditLog({
        actorUserId: adminUser.id, actorRole: adminUser.role, targetUserId: out.user_id,
        action: 'ADMIN_ALL_SESSIONS_REVOKED',
        details: { sessions_ended: out.ended, remaining: out.remaining }
      });
      return sendJson(res, 200, { success: true, revoked: out });
    } catch (err) {
      const code = err.code || err.message;
      const status = code === 'USER_NOT_FOUND' ? 404 : 400;
      return sendJson(res, status, { success: false, error: code });
    }
  }

  const sessionRevokeMatch = pathname.match(/^\/api\/admin\/sessions\/([^/]+)\/revoke$/);
  if (sessionRevokeMatch && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    // The same rule as the all-devices route: the Super Admin alone ends another
    // account's session. Signing out of your own device is not this route.
    if (adminUser.role !== 'super_admin') return sendJson(res, 403, { success: false, error: 'SUPER_ADMIN_REQUIRED', message: 'Only the Super Admin may end another account\'s sessions.' });
    try { uiVisibilityRepo.requireCapability(adminUser, 'sessions.revoke'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    const sessions = require('./repos/sessionsRepo');
    try {
      const out = sessions.revokeSession(decodeURIComponent(sessionRevokeMatch[1]));
      db.recordAuditLog({
        actorUserId: adminUser.id, actorRole: adminUser.role, targetUserId: out.user_id,
        action: 'ADMIN_SESSION_REVOKED',
        details: { session: out.id, ip: out.ip, device: out.device }
      });
      return sendJson(res, 200, { success: true, session: out });
    } catch (err) {
      const code = err.code || err.message;
      return sendJson(res, code === 'SESSION_NOT_FOUND' ? 404 : 400, { success: false, error: code });
    }
  }

  // Pending account approvals: the existing pending accounts, and the two
  // decisions. Sabry's rule is that only the super admin decides, so the
  // restriction is here rather than only on the button: requireAdminContext
  // admits the active top administrator and refuses everyone else with a 403.
  if (pathname === '/api/admin/account-approvals' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    const approvals = require('./repos/accountApprovalsRepo');
    return sendJson(res, 200, { success: true, accounts: approvals.listPending() });
  }

  const accountDecisionMatch = pathname.match(/^\/api\/admin\/account-approvals\/([^/]+)\/(approve|reject)$/);
  if (accountDecisionMatch && req.method === 'POST') {
    const approver = requireAdminContext(req, res);
    if (!approver) return;
    // Sabry's rule for approvals is the same one: the Super Admin decides, not a
    // regular administrator. The tier is checked first: a regular administrator hears the tier rule, not a capability.
    if (approver.role !== 'super_admin') return sendJson(res, 403, { success: false, error: 'SUPER_ADMIN_REQUIRED', message: 'Only the Super Admin approves or rejects a new account.' });
    try { uiVisibilityRepo.requireCapability(approver, 'accounts.approve'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    const approvals = require('./repos/accountApprovalsRepo');
    const accountId = decodeURIComponent(accountDecisionMatch[1]);
    const decision = accountDecisionMatch[2];
    try {
      const body = await parseJsonBody(req);
      const out = approvals.decide(accountId, decision, { actorUserId: approver.id, note: body && body.note });
      // Audited the way the other admin user mutations are: the audit log names the
      // administrator, the account, and the previous and new status.
      db.recordAuditLog({
        actorUserId: approver.id, actorRole: approver.role, targetUserId: accountId,
        action: decision === 'approve' ? 'ADMIN_ACCOUNT_APPROVED' : 'ADMIN_ACCOUNT_REJECTED',
        details: { prevStatus: out.previous_status, newStatus: out.status, note: out.note || null }
      });
      return sendJson(res, 200, { success: true, account: out });
    } catch (err) {
      const code = err.code || err.message;
      const status = code === 'ACCOUNT_NOT_FOUND' ? 404 : (code === 'ACCOUNT_NOT_PENDING' ? 409 : 400);
      return sendJson(res, status, { success: false, error: code });
    }
  }

  // The roles the invitation form offers: read from the roles table, never a
  // list held in the page.
  if (pathname === '/api/admin/roles' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    const roles = require('./repos/identityRepo').listRoles()
      .map((r) => ({ id: r.id, title_ar: r.title_ar, title_en: r.title_en }));
    return sendJson(res, 200, { success: true, roles });
  }

  if (pathname === '/api/admin/invitations' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    const imports = require('./repos/importsRepo');
    return sendJson(res, 200, { success: true, invitations: imports.listInvitations() });
  }

  if (pathname === '/api/admin/invitations' && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'invitations.create'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    const imports = require('./repos/importsRepo');
    try {
      const body = await parseJsonBody(req);
      const inv = imports.createInvitation({
        phone: body.phone, email: body.email || null, role: body.role,
        invitedByUserId: adminUser.id, expiresAt: body.expires_at
      });
      return sendJson(res, 201, { success: true, invitation: inv });
    } catch (err) {
      const code = err.code || err.message;
      return sendJson(res, code === 'INVITATION_ALREADY_OPEN' ? 409 : 400, { success: false, error: code });
    }
  }

  const invitationActMatch = pathname.match(/^\/api\/admin\/invitations\/([^/]+)\/(accept|revoke)$/);
  if (invitationActMatch && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, invitationActMatch[2] === 'accept' ? 'invitations.accept' : 'invitations.revoke'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    const imports = require('./repos/importsRepo');
    const invId = decodeURIComponent(invitationActMatch[1]);
    try {
      if (invitationActMatch[2] === 'accept') {
        const body = await parseJsonBody(req);
        return sendJson(res, 200, { success: true, invitation: imports.acceptInvitation(invId, body.user_id || body.userId) });
      }
      return sendJson(res, 200, { success: true, invitation: imports.revokeInvitation(invId) });
    } catch (err) {
      const code = err.code || err.message;
      // A missing invitation or user is a 404, a missing field is the caller's
      // mistake (400), and a decision the row's state forbids is a 409.
      const status = (code === 'INVITATION_NOT_FOUND' || code === 'USER_NOT_FOUND') ? 404
        : (code === 'ACCEPTED_USER_REQUIRED' ? 400 : 409);
      return sendJson(res, status, { success: false, error: code });
    }
  }

  if (pathname === '/api/admin/break-glass' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    return sendJson(res, 200, { success: true, entries: db.getBreakGlassLog({ limit: 50 }) });
  }

  if (pathname === '/api/admin/break-glass' && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const body = await parseJsonBody(req);
      return sendJson(res, 201, { success: true, entry: db.createBreakGlass(body || {}, adminUser) });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.code || err.message });
    }
  }

  if (pathname === '/api/admin/access-reviews' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    return sendJson(res, 200, { success: true, campaigns: db.getAccessReviewCampaigns() });
  }

  if (pathname === '/api/admin/access-reviews' && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const body = await parseJsonBody(req);
      return sendJson(res, 201, { success: true, campaign: db.createAccessReviewCampaign(body || {}, adminUser) });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.code || err.message });
    }
  }

  // The accounts team card and the operations queue read these two routes.
  // Every figure comes from staff_shift_windows, staff_task_timings or
  // accounts_operations; a metric with no rows behind it comes back null.
  // Presence samples. The employee's own screen posts what it saw in each sample
  // window; the summary returns what those rows add up to and says so plainly
  // when there are none, instead of deriving an idle span from the gaps.
  if (pathname === '/api/accounts/activity/sample' && req.method === 'POST') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      const body = await parseJsonBody(req);
      const row = db.recordActivitySample(user, body || {});
      return sendJson(res, 201, { success: true, sample: { id: row.id, sampled_at: row.sampled_at, interval_ms: row.interval_ms } });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.code || err.message });
    }
  }

  if (pathname === '/api/accounts/activity/summary' && req.method === 'GET') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      const summary = db.getActivitySummary(user, {
        sessionId: searchParams.get('session_id') || null,
        sinceMinutes: searchParams.get('since_minutes') || 60
      });
      return sendJson(res, 200, Object.assign({ success: true }, summary));
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err.message });
    }
  }

  if (pathname === '/api/accounts/team' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    return sendJson(res, 200, { success: true, team: db.getAccountsTeam() });
  }

  if (pathname === '/api/accounts/operations' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    const status = searchParams.get('status') || null;
    const limit = parseInt(searchParams.get('limit') || '100', 10);
    return sendJson(res, 200, { success: true, operations: db.getAccountsOperations({ status, limit }) });
  }

  if (pathname === '/api/accounts/operations' && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const body = await parseJsonBody(req);
      return sendJson(res, 201, { success: true, operation: db.createAccountsOperation(body || {}, adminUser) });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.code || err.message });
    }
  }

  const accOpStatusMatch = pathname.match(/^\/api\/accounts\/operations\/([^/]+)\/status$/);
  if (accOpStatusMatch && req.method === 'POST') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      const body = await parseJsonBody(req);
      const row = db.setAccountsOperationStatus(decodeURIComponent(accOpStatusMatch[1]), body && body.status, {
        actorUserId: user.id, note: body && body.note
      });
      return sendJson(res, 200, { success: true, operation: row });
    } catch (err) {
      const code = err.code || 'OPERATION_STATUS_FAILED';
      return sendJson(res, code === 'OPERATION_NOT_FOUND' ? 404 : 400, { success: false, error: code });
    }
  }

  if (pathname === '/api/accounts/overview' && req.method === 'GET') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    return sendJson(res, 200, { success: true, ...db.getAccountsOverview(user) });
  }

  if (pathname === '/api/accounts/payments' && req.method === 'GET') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    const status = searchParams.get('status') || undefined;
    const verificationStatus = searchParams.get('verificationStatus') || undefined;
    const search = searchParams.get('search') || undefined;
    const items = db.getAccountsPayments({ status, verificationStatus, search });
    return sendJson(res, 200, { success: true, count: items.length, data: items });
  }

  const accPayVerifyMatch = pathname.match(/^\/api\/accounts\/payments\/([^/]+)\/verify$/);
  if (accPayVerifyMatch && req.method === 'PATCH') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      const body = await parseJsonBody(req);
      const reference = decodeURIComponent(accPayVerifyMatch[1]);
      // Verifying a payment is one action with one effect: it marks the payment,
      // allocates it against its schedule line and posts the ledger entries.
      // The old route only flipped a flag, which left the ledger empty.
      if (body && body.verificationStatus && body.verificationStatus !== 'verified') {
        const flagged = db.verifyPaymentRecord(reference, user, body);
        return sendJson(res, 200, { success: true, payment: flagged });
      }
      const data = accountsPortal.verifyPayment(user, reference, { note: (body && body.notes) || null });
      return sendJson(res, 200, { success: true, payment: data.payment, allocation: data.allocation, ledger_group_id: data.ledger_group_id });
    } catch (err) {
      return sendJson(res, err.message === 'PAYMENT_NOT_FOUND' ? 404 : 400, { success: false, error: err.message });
    }
  }

  if (pathname === '/api/accounts/profile' && req.method === 'GET') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try { uiVisibilityRepo.requireCapability(user, 'accounts.profile.read'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    const token = extractSessionToken(req);
    return sendJson(res, 200, { success: true, ...db.getAccountsProfileData(user, token) });
  }

  if (pathname === '/api/accounts/profile/contact' && req.method === 'PATCH') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try { uiVisibilityRepo.requireCapability(user, 'accounts.profile.write'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    try {
      const body = await parseJsonBody(req);
      const data = db.updateAccountsContact(user.id, body || {});
      return sendJson(res, 200, { success: true, ...data });
    } catch (err) {
      return sendJson(res, err.message === 'PHONE_EXISTS' ? 409 : 400, { success: false, error: err.message });
    }
  }

  if (pathname === '/api/accounts/profile/security/alerts' && req.method === 'POST') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try { uiVisibilityRepo.requireCapability(user, 'accounts.profile.write'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    try {
      const body = await parseJsonBody(req);
      if (!body || typeof body.enabled !== 'boolean') {
        return sendJson(res, 400, { success: false, error: 'ALERT_FLAG_REQUIRED' });
      }
      const data = db.saveSecurityAlertPref(user.id, body.enabled);
      return sendJson(res, 200, { success: true, ...data });
    } catch (err) {
      const status = err.message === 'STAFF_PROFILE_MISSING' ? 409 : 400;
      return sendJson(res, status, { success: false, error: err.message });
    }
  }

  if (pathname === '/api/accounts/profile/sessions/terminate-others' && req.method === 'POST') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try { uiVisibilityRepo.requireCapability(user, 'accounts.profile.sessions'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    const token = extractSessionToken(req);
    return sendJson(res, 200, { success: true, ...db.terminateOtherUserSessions(user.id, token) });
  }

  // ==================== ACCOUNTS PORTAL: THE SIX MONEY AREAS ====================
  function accountsFailure(res, err) {
    const status = err && err.status ? err.status : 500;
    return sendJson(res, status, {
      success: false, error: err.message, code: err.code || 'ERROR', details: err.details || undefined
    });
  }

  if (pathname === '/api/accounts/portal/summary' && req.method === 'GET') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try { return sendJson(res, 200, { success: true, data: accountsPortal.summary(user) }); }
    catch (err) { return accountsFailure(res, err); }
  }

  if (pathname === '/api/accounts/portal/collections' && req.method === 'GET') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try { return sendJson(res, 200, { success: true, data: accountsPortal.collections(user) }); }
    catch (err) { return accountsFailure(res, err); }
  }

  const accCollectionDetail = pathname.match(/^\/api\/accounts\/portal\/collections\/([^/]+)(?:\/(approve|reject|reupload|notes))?$/);
  if (accCollectionDetail) {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    const id = decodeURIComponent(accCollectionDetail[1]);
    const action = accCollectionDetail[2] || null;
    try {
      if (req.method === 'GET' && !action) {
        return sendJson(res, 200, { success: true, data: accountsPortal.collectionDetail(user, id) });
      }
      if (req.method === 'POST' && action) {
        const body = await parseJsonBody(req);
        let data;
        if (action === 'approve') data = accountsPortal.approveCollection(user, id, body || {});
        else if (action === 'reject') data = accountsPortal.rejectCollection(user, id, body || {});
        else if (action === 'reupload') data = accountsPortal.requestCollectionReupload(user, id, body || {});
        else data = accountsPortal.addPaymentComment(user, id, body || {});
        return sendJson(res, action === 'notes' ? 201 : 200, { success: true, data });
      }
    } catch (err) { return accountsFailure(res, err); }
  }

  if (pathname === '/api/accounts/portal/bookings' && req.method === 'GET') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try { return sendJson(res, 200, { success: true, data: accountsPortal.bookingsRegister(user) }); }
    catch (err) { return accountsFailure(res, err); }
  }

  const accBookingDetail = pathname.match(/^\/api\/accounts\/portal\/bookings\/([^/]+)(?:\/(notes|activity))?$/);
  // One booking's own history: the cancellation page and the trip-change page
  // both read it, so they read the same rows through one route.
  // The cancellation page's whole record, assembled from the rows behind it.
  const accCancellationRecord = pathname.match(/^\/api\/accounts\/portal\/cancellations\/([^/]+)$/);
  if (accCancellationRecord && req.method === 'GET') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      return sendJson(res, 200, { success: true, data: accountsPortal.cancellationRecord(user, decodeURIComponent(accCancellationRecord[1])) });
    } catch (err) { return accountsFailure(res, err); }
  }

  // Approving a cancellation is a decision, not a payment: the route creates the
  // pending refund request and moves the cancellation out of requested. The refund
  // then walks its own flow, with its own approval and execution, untouched here.
  const accCancellationAction = pathname.match(/^\/api\/accounts\/portal\/cancellations\/([^/]+)\/(reject|approve|notes)$/);
  if (accCancellationAction && req.method === 'POST') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      const body = await parseJsonBody(req);
      const id = decodeURIComponent(accCancellationAction[1]);
      const what = accCancellationAction[2];
      const data = what === 'reject' ? accountsPortal.rejectCancellation(user, id, body && body.reason)
        : what === 'approve' ? accountsPortal.approveCancellation(user, id)
        : accountsPortal.addCancellationNote(user, id, body && body.text);
      return sendJson(res, what === 'notes' ? 201 : 200, { success: true, data });
    } catch (err) { return accountsFailure(res, err); }
  }

  const accBookingHistory = pathname.match(/^\/api\/accounts\/portal\/bookings\/([^/]+)\/history$/);
  if (accBookingHistory && req.method === 'GET') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      return sendJson(res, 200, { success: true, data: accountsPortal.bookingHistory(user, decodeURIComponent(accBookingHistory[1])) });
    } catch (err) { return accountsFailure(res, err); }
  }

  if (accBookingDetail && req.method === 'GET' && accBookingDetail[2] === 'activity') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      return sendJson(res, 200, { success: true, data: accountsPortal.bookingActivityLog(user, decodeURIComponent(accBookingDetail[1])) });
    } catch (err) { return accountsFailure(res, err); }
  }

  if (accBookingDetail && req.method === 'GET' && !accBookingDetail[2]) {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      return sendJson(res, 200, { success: true, data: accountsPortal.bookingDetail(user, decodeURIComponent(accBookingDetail[1])) });
    } catch (err) { return accountsFailure(res, err); }
  }

  if (accBookingDetail && req.method === 'POST' && accBookingDetail[2] === 'notes') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      const body = await parseJsonBody(req);
      return sendJson(res, 201, { success: true, data: accountsPortal.addBookingNote(user, decodeURIComponent(accBookingDetail[1]), body || {}) });
    } catch (err) { return accountsFailure(res, err); }
  }

  const accPaymentAction = pathname.match(/^\/api\/accounts\/portal\/payments\/([^/]+)\/(approve|comments)$/);
  if (accPaymentAction && req.method === 'POST') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      const body = await parseJsonBody(req);
      const id = decodeURIComponent(accPaymentAction[1]);
      const data = accPaymentAction[2] === 'approve'
        ? accountsPortal.approveBookingPayment(user, id, body || {})
        : accountsPortal.addPaymentComment(user, id, body || {});
      return sendJson(res, accPaymentAction[2] === 'comments' ? 201 : 200, { success: true, data });
    } catch (err) { return accountsFailure(res, err); }
  }

  if (pathname === '/api/accounts/portal/trip-changes' && req.method === 'GET') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try { return sendJson(res, 200, { success: true, data: accountsPortal.tripChangeCompanies(user) }); }
    catch (err) { return accountsFailure(res, err); }
  }

  // One program or trip change, for its detail page.
  const accTripChangeRecord = pathname.match(/^\/api\/accounts\/portal\/change-requests\/([^/]+)$/);
  if (accTripChangeRecord && req.method === 'GET') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      return sendJson(res, 200, { success: true, data: accountsPortal.tripChangeRecord(user, decodeURIComponent(accTripChangeRecord[1])) });
    } catch (err) { return accountsFailure(res, err); }
  }

  // Completing a change request: executed or rejected, and nothing else.
  const accChangeRequestComplete = pathname.match(/^\/api\/accounts\/portal\/change-requests\/([^/]+)\/complete$/);
  if (accChangeRequestComplete && req.method === 'POST') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      const body = await parseJsonBody(req);
      return sendJson(res, 200, { success: true, data: accountsPortal.completeChangeRequest(user, decodeURIComponent(accChangeRequestComplete[1]), body || {}) });
    } catch (err) { return accountsFailure(res, err); }
  }

  const accTripChangeCompany = pathname.match(/^\/api\/accounts\/portal\/trip-changes\/([^/]+)$/);
  if (accTripChangeCompany && req.method === 'GET') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      return sendJson(res, 200, { success: true, data: accountsPortal.tripChangeCompany(user, decodeURIComponent(accTripChangeCompany[1])) });
    } catch (err) { return accountsFailure(res, err); }
  }

  if (pathname === '/api/accounts/portal/presence' && (req.method === 'GET' || req.method === 'POST')) {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      if (req.method === 'GET') return sendJson(res, 200, { success: true, data: accountsPortal.presenceState(user) });
      const body = await parseJsonBody(req);
      return sendJson(res, 200, { success: true, data: accountsPortal.setPresenceState(user, body && body.state) });
    } catch (err) { return accountsFailure(res, err); }
  }

  if (pathname === '/api/accounts/portal/reports/catalogue' && req.method === 'GET') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try { return sendJson(res, 200, { success: true, data: reportsRepo.catalogue() }); }
    catch (err) { return accountsFailure(res, err); }
  }

  if (pathname === '/api/accounts/portal/reports/runs' && req.method === 'GET') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      return sendJson(res, 200, { success: true, data: reportsRepo.listReportRuns({
        kind: searchParams.get('kind') || 'all',
        from: searchParams.get('from') || '',
        to: searchParams.get('to') || ''
      }) });
    } catch (err) { return accountsFailure(res, err); }
  }

  if (pathname === '/api/accounts/portal/reports/generate' && req.method === 'POST') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      const body = await parseJsonBody(req);
      return sendJson(res, 201, { success: true, data: reportsRepo.generateReport(user, body || {}) });
    } catch (err) { return accountsFailure(res, err); }
  }

  const accReportDownload = pathname.match(/^\/api\/accounts\/portal\/reports\/runs\/([^/]+)\/download$/);
  if (accReportDownload && req.method === 'GET') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      const file = reportsRepo.reportFile(decodeURIComponent(accReportDownload[1]));
      if (!file) return sendJson(res, 404, { success: false, error: 'REPORT_FILE_MISSING' });
      const bytes = require('fs').readFileSync(file.path);
      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Length': bytes.length,
        'Content-Disposition': 'attachment; filename="' + file.filename.replace(/[^a-zA-Z0-9._-]/g, '_') + '"',
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff'
      });
      return res.end(bytes);
    } catch (err) { return accountsFailure(res, err); }
  }

  if (pathname === '/api/accounts/portal/reports/templates' && (req.method === 'GET' || req.method === 'POST')) {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      if (req.method === 'GET') return sendJson(res, 200, { success: true, data: reportsRepo.listTemplates() });
      const body = await parseJsonBody(req);
      return sendJson(res, 201, { success: true, data: reportsRepo.createTemplate(user, body || {}) });
    } catch (err) { return accountsFailure(res, err); }
  }

  const accReportTemplateStatus = pathname.match(/^\/api\/accounts\/portal\/reports\/templates\/([^/]+)\/status$/);
  if (accReportTemplateStatus && req.method === 'POST') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      const body = await parseJsonBody(req);
      return sendJson(res, 200, { success: true, data: reportsRepo.setTemplateStatus(user, decodeURIComponent(accReportTemplateStatus[1]), (body || {}).status) });
    } catch (err) { return accountsFailure(res, err); }
  }

  if (pathname === '/api/accounts/portal/backups' && (req.method === 'GET' || req.method === 'POST')) {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      if (req.method === 'GET') {
        return sendJson(res, 200, { success: true, data: reportsRepo.listBackups({
          kind: searchParams.get('kind') || 'all',
          from: searchParams.get('from') || '',
          to: searchParams.get('to') || ''
        }) });
      }
      const body = await parseJsonBody(req);
      return sendJson(res, 201, { success: true, data: reportsRepo.runBackup(user, body || {}) });
    } catch (err) { return accountsFailure(res, err); }
  }

  const accBackupRestore = pathname.match(/^\/api\/accounts\/portal\/backups\/([^/]+)\/restore$/);
  if (accBackupRestore && req.method === 'POST') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      return sendJson(res, 201, { success: true, data: reportsRepo.runRestore(user, decodeURIComponent(accBackupRestore[1])) });
    } catch (err) { return accountsFailure(res, err); }
  }

  if (pathname === '/api/accounts/portal/storage' && req.method === 'GET') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try { return sendJson(res, 200, { success: true, data: reportsRepo.storagePanel() }); }
    catch (err) { return accountsFailure(res, err); }
  }

  if (pathname === '/api/accounts/portal/cancellations' && req.method === 'GET') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      const filters = {
        section: searchParams.get('section') || 'all',
        query: searchParams.get('q') || '',
        source: searchParams.get('source') || 'all',
        cancellation_status: searchParams.get('cancellation_status') || 'all',
        refund_status: searchParams.get('refund_status') || 'all',
        dateFrom: searchParams.get('from') || '',
        dateTo: searchParams.get('to') || '',
        hasPendingPayments: searchParams.get('has_pending') === '1'
      };
      return sendJson(res, 200, { success: true, data: accountsPortal.cancellationRegister(user, filters) });
    } catch (err) { return accountsFailure(res, err); }
  }

  // The employee's own settings: notification and display preferences.
  if (pathname === '/api/accounts/portal/preferences' && req.method === 'GET') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try { return sendJson(res, 200, { success: true, data: accountsPortal.preferencesState(user) }); }
    catch (err) { return accountsFailure(res, err); }
  }

  const accPrefsSave = pathname.match(/^\/api\/accounts\/portal\/preferences\/(notifications|display)$/);
  if (accPrefsSave && req.method === 'POST') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      const body = await parseJsonBody(req);
      return sendJson(res, 200, { success: true, data: accountsPortal.savePreferences(user, accPrefsSave[1], body) });
    } catch (err) { return accountsFailure(res, err); }
  }

  // What the employee's role allows, and the permission requests they filed.
  if (pathname === '/api/accounts/portal/permissions' && req.method === 'GET') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try { return sendJson(res, 200, { success: true, data: accountsPortal.permissionCatalogue(user) }); }
    catch (err) { return accountsFailure(res, err); }
  }

  if (pathname === '/api/accounts/portal/permission-requests' && req.method === 'POST') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      const body = await parseJsonBody(req);
      return sendJson(res, 201, { success: true, data: accountsPortal.requestPermissionChange(user, body) });
    } catch (err) { return accountsFailure(res, err); }
  }

  if (pathname === '/api/accounts/portal/profile' && req.method === 'GET') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try { return sendJson(res, 200, { success: true, data: accountsPortal.staffProfile(user) }); }
    catch (err) { return accountsFailure(res, err); }
  }

  if (pathname === '/api/accounts/portal/settlements/summary' && req.method === 'GET') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try { return sendJson(res, 200, { success: true, data: accountsPortal.settlementCounts(user) }); }
    catch (err) { return accountsFailure(res, err); }
  }

  if (pathname === '/api/accounts/portal/customers' && req.method === 'GET') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try { return sendJson(res, 200, { success: true, data: accountsPortal.customers(user) }); }
    catch (err) { return accountsFailure(res, err); }
  }

  const accCustomerDetail = pathname.match(/^\/api\/accounts\/portal\/customers\/([^/]+)$/);
  if (accCustomerDetail && req.method === 'GET') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      return sendJson(res, 200, { success: true, data: accountsPortal.customerDetail(user, decodeURIComponent(accCustomerDetail[1])) });
    } catch (err) { return accountsFailure(res, err); }
  }

  if (pathname === '/api/accounts/portal/dashboard' && req.method === 'GET') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try { return sendJson(res, 200, { success: true, data: accountsPortal.dashboard(user) }); }
    catch (err) { return accountsFailure(res, err); }
  }

  if (pathname === '/api/accounts/portal/verification' && req.method === 'GET') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      const data = accountsPortal.listVerificationQueue(user);
      return sendJson(res, 200, { success: true, count: data.length, data });
    } catch (err) { return accountsFailure(res, err); }
  }

  const accVerifyMatch = pathname.match(/^\/api\/accounts\/portal\/verification\/([^/]+)\/(confirm|reject)$/);
  if (accVerifyMatch && req.method === 'POST') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    const reference = decodeURIComponent(accVerifyMatch[1]);
    const action = accVerifyMatch[2];
    try { uiVisibilityRepo.requireCapability(user, 'payments.verify'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    try {
      const body = await parseJsonBody(req);
      const data = action === 'confirm'
        ? accountsPortal.verifyPayment(user, reference, body || {})
        : accountsPortal.rejectPayment(user, reference, body || {});
      return sendJson(res, 200, { success: true, data });
    } catch (err) { return accountsFailure(res, err); }
  }

  if (pathname === '/api/accounts/portal/refunds' && req.method === 'GET') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      const data = accountsPortal.listRefunds(user);
      return sendJson(res, 200, { success: true, count: data.length, data });
    } catch (err) { return accountsFailure(res, err); }
  }

  if (pathname === '/api/accounts/portal/refunds' && req.method === 'POST') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      const body = await parseJsonBody(req);
      return sendJson(res, 201, { success: true, data: accountsPortal.prepareRefund(user, body || {}) });
    } catch (err) { return accountsFailure(res, err); }
  }

  const accRefundDecision = pathname.match(/^\/api\/accounts\/portal\/refunds\/([^/]+)\/decision$/);
  if (accRefundDecision && req.method === 'POST') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try { uiVisibilityRepo.requireCapability(user, 'refunds.decide'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    try {
      const body = await parseJsonBody(req);
      return sendJson(res, 200, { success: true, data: accountsPortal.decideRefund(user, decodeURIComponent(accRefundDecision[1]), body || {}) });
    } catch (err) { return accountsFailure(res, err); }
  }

  const accRefundAdjDecision = pathname.match(/^\/api\/accounts\/portal\/refunds\/adjustments\/([^/]+)\/decision$/);
  if (accRefundAdjDecision && req.method === 'POST') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      const body = await parseJsonBody(req);
      return sendJson(res, 200, { success: true, data: accountsPortal.decideRefundAdjustment(user, decodeURIComponent(accRefundAdjDecision[1]), body || {}) });
    } catch (err) { return accountsFailure(res, err); }
  }

  const accRefundAction = pathname.match(/^\/api\/accounts\/portal\/refunds\/([^/]+)\/(notes|adjustments|disputes|disputes\/resolve|transfer|transfer-failed|retry-transfer|confirm-receipt|reminder)$/);
  const REFUND_TRANSFER_ACTIONS = ['transfer', 'retry-transfer', 'transfer-failed'];
  if (accRefundAction && req.method === 'POST') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    const id = decodeURIComponent(accRefundAction[1]);
    const action = accRefundAction[2];
    if (REFUND_TRANSFER_ACTIONS.indexOf(action) !== -1) {
      try { uiVisibilityRepo.requireCapability(user, 'refunds.transfer'); }
      catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    }
    try {
      const body = await parseJsonBody(req);
      let data;
      if (action === 'notes') data = accountsPortal.addRefundNote(user, id, body || {});
      else if (action === 'adjustments') data = accountsPortal.requestRefundAdjustment(user, id, body || {});
      else if (action === 'disputes') data = accountsPortal.openRefundDispute(user, id, body || {});
      else if (action === 'disputes/resolve') data = accountsPortal.resolveRefundDispute(user, id, body || {});
      else if (action === 'transfer') data = accountsPortal.recordRefundTransfer(user, id, body || {});
      else if (action === 'transfer-failed') data = accountsPortal.markRefundTransferFailed(user, id, body || {});
      else if (action === 'retry-transfer') data = accountsPortal.retryRefundTransfer(user, id);
      else if (action === 'confirm-receipt') data = accountsPortal.confirmRefundReceipt(user, id, body || {});
      else data = accountsPortal.scheduleRefundReminder(user, id, body || {});
      return sendJson(res, (action === 'notes' || action === 'adjustments' || action === 'disputes') ? 201 : 200, { success: true, data });
    } catch (err) { return accountsFailure(res, err); }
  }

  const accRefundDetail = pathname.match(/^\/api\/accounts\/portal\/refunds\/([^/]+)$/);
  if (accRefundDetail && req.method === 'GET') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      return sendJson(res, 200, { success: true, data: accountsPortal.getRefundDetail(user, decodeURIComponent(accRefundDetail[1])) });
    } catch (err) { return accountsFailure(res, err); }
  }

  if (pathname === '/api/accounts/portal/settlements' && req.method === 'GET') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      const data = accountsPortal.listSettlements(user);
      return sendJson(res, 200, { success: true, count: data.length, data });
    } catch (err) { return accountsFailure(res, err); }
  }

  if (pathname === '/api/accounts/portal/settlements' && req.method === 'POST') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      const body = await parseJsonBody(req);
      return sendJson(res, 201, { success: true, data: accountsPortal.prepareSettlement(user, body || {}) });
    } catch (err) { return accountsFailure(res, err); }
  }

  const accSettlementMatch = pathname.match(/^\/api\/accounts\/portal\/settlements\/([^/]+)(?:\/(approve|execute|confirm|prepare|submit|return|notes))?$/);
  if (accSettlementMatch && req.method === 'GET' && !accSettlementMatch[2]) {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      return sendJson(res, 200, { success: true, data: accountsPortal.settlementDetail(user, decodeURIComponent(accSettlementMatch[1])) });
    } catch (err) { return accountsFailure(res, err); }
  }

  if (accSettlementMatch && req.method === 'POST') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    const id = decodeURIComponent(accSettlementMatch[1]);
    const action = accSettlementMatch[2] || 'approve';
    // A step an employee may never take is refused on the role, before the capability:
    // the same rule as the tier, one level down. Approving and executing a settlement
    // are the administration's, whatever an account was granted.
    if ((action === 'approve' || action === 'execute') && ['admin', 'super_admin'].indexOf(user.role) === -1) {
      return sendJson(res, 403, { success: false, error: 'ADMIN_ONLY', code: 'ADMIN_ONLY', message: 'اعتماد التسوية أو تنفيذها قرار الإدارة.' });
    }
    // The employee's own steps are not the approval. Preparing, submitting, returning
    // and annotating a settlement used to ask for the approval capability, which only
    // mattered while a capability was allowed unless denied; now it would refuse the
    // preparer their own work.
    const settlementCapability = action === 'execute' ? 'settlements.execute'
      : (action === 'approve' ? 'settlements.approve'
        : (action === 'confirm' ? 'settlements.confirm' : 'settlements.prepare'));
    try { uiVisibilityRepo.requireCapability(user, settlementCapability); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    try {
      const body = await parseJsonBody(req);
      let data;
      if (action === 'execute') data = accountsPortal.executeSettlement(user, id, body || {});
      else if (action === 'confirm') data = accountsPortal.confirmSettlement(user, id, body || {});
      else if (action === 'prepare') data = accountsPortal.prepareSettlementAgain(user, id);
      else if (action === 'submit') data = accountsPortal.submitSettlementForApproval(user, id);
      else if (action === 'return') data = accountsPortal.returnSettlement(user, id, body || {});
      else if (action === 'notes') data = accountsPortal.addSettlementNote(user, id, body || {});
      else data = accountsPortal.approveSettlement(user, id);
      return sendJson(res, action === 'notes' ? 201 : 200, { success: true, data });
    } catch (err) { return accountsFailure(res, err); }
  }

  // Opening a reconciliation case by hand, from the accounts centre. The permission is its
  // own capability (reconciliation.create) so an accounts account that should not open cases
  // cannot, and no import or detector opens one on its own.
  if (pathname === '/api/accounts/portal/reconciliation/cases' && req.method === 'POST') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try { uiVisibilityRepo.requireCapability(user, 'reconciliation.create'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    try {
      const body = await parseJsonBody(req);
      return sendJson(res, 201, { success: true, data: accountsPortal.createReconciliationCase(user, body || {}) });
    } catch (err) { return accountsFailure(res, err); }
  }

  if (pathname === '/api/accounts/portal/ledger' && req.method === 'GET') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      const data = accountsPortal.listLedger(user, {
        bookingId: searchParams.get('bookingId') || null,
        accountCode: searchParams.get('accountCode') || null,
        limit: searchParams.get('limit') || null
      });
      return sendJson(res, 200, { success: true, count: data.length, data });
    } catch (err) { return accountsFailure(res, err); }
  }

  if (pathname === '/api/accounts/portal/ledger/balances' && req.method === 'GET') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try { return sendJson(res, 200, { success: true, data: accountsPortal.ledgerBalances(user) }); }
    catch (err) { return accountsFailure(res, err); }
  }

  if (pathname === '/api/accounts/portal/reconciliation' && req.method === 'GET') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      const data = accountsPortal.listReconciliation(user);
      return sendJson(res, 200, { success: true, count: data.length, data });
    } catch (err) { return accountsFailure(res, err); }
  }

  if (pathname === '/api/accounts/portal/payroll' && req.method === 'GET') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      const data = accountsPortal.listPayroll(user, {
        year: searchParams.get('year') || null,
        month: searchParams.get('month') || null
      });
      return sendJson(res, 200, { success: true, data });
    } catch (err) { return accountsFailure(res, err); }
  }

  if (pathname === '/api/accounts/portal/payroll/run' && req.method === 'POST') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try { uiVisibilityRepo.requireCapability(user, 'payroll.run'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    try {
      const body = await parseJsonBody(req);
      return sendJson(res, 201, { success: true, data: accountsPortal.runPayroll(user, body || {}) });
    } catch (err) { return accountsFailure(res, err); }
  }

  const accPayrollApprove = pathname.match(/^\/api\/accounts\/portal\/payroll\/([^/]+)\/approve$/);
  if (accPayrollApprove && req.method === 'POST') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try { uiVisibilityRepo.requireCapability(user, 'payroll.approve'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    try {
      return sendJson(res, 200, { success: true, data: accountsPortal.approvePayroll(user, decodeURIComponent(accPayrollApprove[1])) });
    } catch (err) { return accountsFailure(res, err); }
  }

  // ==================== ADMIN CONTROL CENTER & GOVERNANCE APIS (PROTECTED) ====================
  function requireAdminContext(req, res) {
    const user = getSessionUser(req);
    if (!user) {
      sendJson(res, 401, { success: false, error: 'AUTH_REQUIRED', message: 'Authentication required' });
      return null;
    }
    // Both administrator tiers reach the console. What separates them is decided
    // route by route: the session ends and the account approvals are the Super
    // Admin's alone, and every other admin route stays open to a regular admin.
    if ((user.role !== 'admin' && user.role !== 'super_admin') || (user.status || 'active') !== 'active') {
      sendJson(res, 403, { success: false, error: 'ADMIN_FORBIDDEN', message: 'Active administrator role required' });
      return null;
    }
    return user;
  }

  // The IP-block routes are decided by the capability, not by the admin tier: a block is
  // a recorded decision about a third party's address, so who may make it is a grant
  // somebody handed out on purpose. The admin tier still reaches it (the Super Admin
  // bypasses the grant store by design); a regular account holding the grant reaches it
  // too, and that is what makes the permission a real gate rather than decoration.
  function requireIpBlockActor(req, res) {
    const user = getSessionUser(req);
    if (!user) {
      sendJson(res, 401, { success: false, error: 'AUTH_REQUIRED', message: 'Authentication required' });
      return null;
    }
    if (String(user.status || 'active').toLowerCase() !== 'active') {
      sendJson(res, 403, { success: false, error: 'ACCOUNT_NOT_ACTIVE', message: 'Active account required' });
      return null;
    }
    try { uiVisibilityRepo.requireCapability(user, 'security.ipblock'); }
    catch (err) {
      sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message });
      return null;
    }
    return user;
  }


  // What this person must leave out of the interface. The pages read this and
  // render nothing at all for what it names; there is no locked placeholder.
  if (pathname === '/api/ui/visibility' && req.method === 'GET') {
    const user = getSessionUser(req);
    if (!user) {
      sendJson(res, 401, { success: false, error: 'AUTH_REQUIRED', message: 'Authentication required' });
      return;
    }
    try {
      return sendJson(res, 200, { success: true, data: uiVisibilityRepo.visibilityFor(user.id) });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err.message });
    }
  }

  if (pathname === '/api/admin/ui-visibility' && req.method === 'GET') {
    const admin = requireAdminContext(req, res);
    if (!admin) return;
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      const userId = url.searchParams.get('user_id') || '';
      const board = uiVisibilityRepo.visibilityBoard({ user_id: userId });
      return sendJson(res, 200, { success: true, data: board });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err.message });
    }
  }

  if (pathname === '/api/admin/ui-visibility/hide' && req.method === 'POST') {
    const admin = requireAdminContext(req, res);
    if (!admin) return;
    // An administrator who can edit another administrator's denials is editing
    // that person's permissions, and no version of the tier rule allows it. The
    // board is the Super Admin's to write.
    if (admin.role !== 'super_admin') return sendJson(res, 403, { success: false, error: 'SUPER_ADMIN_REQUIRED', message: 'Only the Super Admin changes what an administrator may see or do.' });
    try {
      const body = await parseJsonBody(req);
      const data = uiVisibilityRepo.hideForUser(admin, body || {});
      return sendJson(res, data.created ? 201 : 200, { success: true, data });
    } catch (err) {
      return sendJson(res, err.status || 500, { success: false, error: err.code || 'ERROR', message: err.message });
    }
  }

  if (pathname === '/api/admin/ui-visibility/show' && req.method === 'POST') {
    const admin = requireAdminContext(req, res);
    if (!admin) return;
    if (admin.role !== 'super_admin') return sendJson(res, 403, { success: false, error: 'SUPER_ADMIN_REQUIRED', message: 'Only the Super Admin changes what an administrator may see or do.' });
    try {
      const body = await parseJsonBody(req);
      const data = uiVisibilityRepo.showForUser(admin, body || {});
      return sendJson(res, 200, { success: true, data });
    } catch (err) {
      return sendJson(res, err.status || 500, { success: false, error: err.code || 'ERROR', message: err.message });
    }
  }

  // notifications for the admin portal, written by real events only
  if (pathname === '/api/admin/notifications' && req.method === 'GET') {
    const user = requireAdminContext(req, res);
    if (!user) return;
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      const unreadOnly = url.searchParams.get('unread') === '1';
      const rows = opsRepo.listUserNotifications(user.id, { unreadOnly, limit: 100 }).filter((n) => n.portal === 'admin');
      return sendJson(res, 200, { success: true, count: rows.length, summary: opsRepo.userNotificationSummary(user.id), data: rows });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err.message });
    }
  }

  const adminNotifReadMatch = pathname.match(/^\/api\/admin\/notifications\/([^/]+)\/read$/);
  if (adminNotifReadMatch && req.method === 'POST') {
    const user = requireAdminContext(req, res);
    if (!user) return;
    // Read the row before writing it: a notice addressed to another administrator
    // is refused without being touched.
    const notifId = decodeURIComponent(adminNotifReadMatch[1]);
    const existing = opsRepo.getNotification(notifId);
    if (!existing || existing.recipient_user_id !== user.id) return sendJson(res, 404, { success: false, error: 'NOTIFICATION_NOT_FOUND' });
    const row = opsRepo.markNotificationRead(notifId, true);
    return sendJson(res, 200, { success: true, data: row });
  }

  if (pathname === '/api/admin/notifications/read-all' && req.method === 'POST') {
    const user = requireAdminContext(req, res);
    if (!user) return;
    return sendJson(res, 200, { success: true, ...opsRepo.markAllUserNotificationsRead(user.id) });
  }

  // 7m2. The internal request clock: the board, one request's clocks, its settings.
  if (pathname === '/api/admin/sla/board' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    return sendJson(res, 200, { success: true, data: slaRepo.boardSummary() });
  }

  if (pathname === '/api/admin/sla/settings' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    return sendJson(res, 200, { success: true, data: slaRepo.getSettings() });
  }

  if (pathname === '/api/admin/sla/settings' && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'settings.sla'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    try {
      const body = await parseJsonBody(req);
      if (body && body.first_response_minutes != null) slaRepo.saveSetting('internal_request_sla_minutes', body.first_response_minutes);
      if (body && body.reassignment_minutes != null) slaRepo.saveSetting('internal_reassignment_sla_minutes', body.reassignment_minutes);
      return sendJson(res, 200, { success: true, data: slaRepo.getSettings() });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  const requestSlaMatch = pathname.match(/^\/api\/admin\/requests\/([^/]+)\/sla$/);
  if (requestSlaMatch && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    const requestId = decodeURIComponent(requestSlaMatch[1]);
    const request = db.getRequestById(requestId);
    if (!request) return sendJson(res, 404, { success: false, error: 'NOT_FOUND' });
    return sendJson(res, 200, { success: true, data: slaRepo.listForRequest(request.id) });
  }

  // 7m3. Assignment: the rule, and putting a request on a named employee.
  if (pathname === '/api/admin/requests/assignment-rule' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    const crm = require('./repos/crmRepo');
    return sendJson(res, 200, { success: true, data: Object.assign({}, crm.assignmentSettings(), { pick: crm.pickAssignee(), candidates: crm.assignmentCandidates() }) });
  }

  if (pathname === '/api/admin/requests/assignment-rule' && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'settings.assignment_rule'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    const crm = require('./repos/crmRepo');
    try {
      const body = await parseJsonBody(req);
      if (!body || typeof body !== 'object') return sendJson(res, 400, { success: false, error: 'EMPTY_BODY' });
      if (body.auto_assign_on_create !== undefined && typeof body.auto_assign_on_create !== 'boolean') {
        return sendJson(res, 400, { success: false, error: 'auto_assign_on_create must be true or false' });
      }
      if (body.daily_capacity !== undefined && (typeof body.daily_capacity !== 'number' || !Number.isFinite(body.daily_capacity))) {
        return sendJson(res, 400, { success: false, error: 'daily_capacity must be a number' });
      }
      if (body.auto_assign_on_create !== undefined) crm.saveAssignmentSetting('auto_assign_on_create', body.auto_assign_on_create);
      if (body.daily_capacity !== undefined) crm.saveAssignmentSetting('assignment_daily_capacity', body.daily_capacity);
      return sendJson(res, 200, { success: true, data: Object.assign({}, crm.assignmentSettings(), { pick: crm.pickAssignee(), candidates: crm.assignmentCandidates() }) });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  const autoAssignMatch = pathname.match(/^\/api\/admin\/requests\/([^/]+)\/auto-assign$/);
  if (autoAssignMatch && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'requests.assign'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    const crm = require('./repos/crmRepo');
    const requestId = decodeURIComponent(autoAssignMatch[1]);
    if (!db.getRequestById(requestId)) return sendJson(res, 404, { success: false, error: 'NOT_FOUND' });
    const assignment = crm.autoAssign(requestId, { assignedByUserId: adminUser.id, reason: 'توزيع آلي من لوحة الطلبات' });
    if (!assignment) return sendJson(res, 409, { success: false, error: 'NO_EMPLOYEE_AVAILABLE' });
    return sendJson(res, 200, { success: true, data: assignment });
  }

  // Who is working today and on which shift, from sales_work_sessions.
  // The rule that says which shift kind belongs to which time of day. One named
  // value, set by the administrator; until it is set the rule is not active.
  if (pathname === '/api/admin/shifts/rules' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const shifts = require('./repos/shiftsRepo');
      return sendJson(res, 200, { success: true, data: shifts.rules() });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: 'SHIFT_RULES_READ_FAILED' });
    }
  }

  if (pathname === '/api/admin/shifts/rules' && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'shifts.rules'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    try {
      const body = await parseJsonBody(req);
      const shifts = require('./repos/shiftsRepo');
      const saved = shifts.setWindow({ morningFrom: body && body.morningFrom, morningTo: body && body.morningTo }, adminUser);
      return sendJson(res, 200, { success: true, data: shifts.rules(), saved: saved });
    } catch (err) {
      return sendJson(res, err.status || 500, { success: false, error: err.code || 'SHIFT_RULES_SAVE_FAILED', message: err.message });
    }
  }

  // Exceptions: a second shift in the same day, approved for one employee and
  // one day. Every grant and revocation is in the audit trail.
  if (pathname === '/api/admin/shifts/exceptions' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const shifts = require('./repos/shiftsRepo');
      const day = searchParams.get('date') || '';
      const rows = shifts.listExceptions(day || undefined);
      return sendJson(res, 200, { success: true, count: rows.length, data: rows });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: 'SHIFT_EXCEPTIONS_READ_FAILED' });
    }
  }

  if (pathname === '/api/admin/shifts/exceptions' && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'shifts.exceptions.create'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    try {
      const body = await parseJsonBody(req);
      const shifts = require('./repos/shiftsRepo');
      const row = shifts.grantException(body || {}, adminUser);
      return sendJson(res, 201, { success: true, data: row });
    } catch (err) {
      return sendJson(res, err.status || 500, { success: false, error: err.code || 'SHIFT_EXCEPTION_FAILED', message: err.message });
    }
  }

  const shiftExceptionRevoke = pathname.match(/^\/api\/admin\/shifts\/exceptions\/([^/]+)\/revoke$/);
  if (shiftExceptionRevoke && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'shifts.exceptions.revoke'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    try {
      const shifts = require('./repos/shiftsRepo');
      const row = shifts.revokeException(decodeURIComponent(shiftExceptionRevoke[1]), adminUser);
      return sendJson(res, 200, { success: true, data: row });
    } catch (err) {
      return sendJson(res, err.status || 500, { success: false, error: err.code || 'SHIFT_EXCEPTION_REVOKE_FAILED', message: err.message });
    }
  }

  // The administrator records a bonus decision on a shift's overtime hours.
  // This is not payroll: it records the decision, nothing more.
  const shiftBonus = pathname.match(/^\/api\/admin\/shifts\/([^/]+)\/bonus$/);
  if (shiftBonus && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'shifts.bonus'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    try {
      const body = await parseJsonBody(req);
      const shifts = require('./repos/shiftsRepo');
      const row = shifts.recordBonus({
        sessionId: decodeURIComponent(shiftBonus[1]),
        amountPiastres: body && body.amountPiastres,
        note: body && body.note
      }, adminUser);
      return sendJson(res, 201, { success: true, data: row });
    } catch (err) {
      return sendJson(res, err.status || 500, { success: false, error: err.code || 'SHIFT_BONUS_FAILED', message: err.message });
    }
  }

  if (pathname === '/api/admin/shifts/today' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const shifts = require('./repos/shiftsRepo');
      // One day at a time, today unless a date is asked for, so the card can also
      // answer for yesterday when a shift ran past midnight.
      const url = new URL(req.url, 'http://127.0.0.1');
      const day = url.searchParams.get('date') || '';
      const at = /^\d{4}-\d{2}-\d{2}$/.test(day) ? new Date(day + 'T12:00:00') : null;
      return sendJson(res, 200, { success: true, data: shifts.today(new Date(), at) });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: 'SHIFTS_READ_FAILED' });
    }
  }

  // Marketing channels and campaigns, read from the tables.
  if (pathname === '/api/admin/marketing/overview' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const marketing = require('./repos/marketingRepo');
      return sendJson(res, 200, {
        success: true,
        data: { channels: marketing.listChannels(), campaigns: marketing.listCampaigns(100) }
      });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: 'MARKETING_READ_FAILED' });
    }
  }

  // Company documents the database holds.
  if (pathname === '/api/admin/companies/documents' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const documents = require('./repos/documentsRepo');
      const rows = documents.listCompanyDocuments(200);
      return sendJson(res, 200, { success: true, data: rows, summary: documents.summary(rows) });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: 'DOCUMENTS_READ_FAILED' });
    }
  }

  // The administrator uploads a document: Miqat's own, or a company's file on
  // that company's behalf. The bytes go into a folder inside the project.
  if (pathname === '/api/admin/documents' && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const peek = await readUploadBody(req);
      // The signed company agreement is a different decision from a general company
      // document, and both arrive on this route with a kind. One capability for both
      // would make the grant wider than the decision behind it.
      const needed = String((peek && peek.kind) || '') === 'contract' ? 'agreements.upload' : 'documents.upload';
      try { uiVisibilityRepo.requireCapability(adminUser, needed); }
      catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
      const body = peek;
      const store = require('./repos/documentStore');
      const scope = String((body && body.scope) || 'company');
      let ownerType;
      let ownerId;
      if (scope === 'miqat') {
        ownerType = store.MIQAT.owner_type;
        ownerId = store.MIQAT.owner_id;
      } else {
        ownerType = 'company';
        ownerId = String((body && body.companyId) || '');
        const companiesRepo = require('./repos/companiesRepo');
        const company = ownerId ? companiesRepo.getCompany(ownerId) : null;
        if (!company) return sendJson(res, 404, { success: false, error: 'COMPANY_NOT_FOUND' });
      }
      const row = store.save({
        ownerType: ownerType,
        ownerId: ownerId,
        kind: body && body.kind,
        filename: body && body.filename,
        data: body && body.data,
        uploadedByUserId: adminUser.id,
        actorRole: adminUser.role
      });
      return sendJson(res, 201, { success: true, data: row });
    } catch (err) {
      return sendJson(res, err.status || 500, { success: false, error: err.code || 'DOCUMENT_UPLOAD_FAILED', message: err.message });
    }
  }

  // The administrator approves a document a company uploaded.
  const adminDocApprove = pathname.match(/^\/api\/admin\/documents\/([^/]+)\/approve$/);
  if (adminDocApprove && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'documents.approve'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    try {
      const store = require('./repos/documentStore');
      const row = store.approve(decodeURIComponent(adminDocApprove[1]), adminUser);
      return sendJson(res, 200, { success: true, data: row });
    } catch (err) {
      return sendJson(res, err.status || 500, { success: false, error: err.code || 'DOCUMENT_APPROVE_FAILED', message: err.message });
    }
  }

  // The administrator starts reviewing a company document. Reading it leaves a
  // recorded interval that the approval closes.
  const adminDocReview = pathname.match(/^\/api\/admin\/documents\/([^/]+)\/review$/);
  if (adminDocReview && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'documents.approve'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    try {
      const store = require('./repos/documentStore');
      const row = store.startReview(decodeURIComponent(adminDocReview[1]), adminUser);
      return sendJson(res, 200, { success: true, data: row });
    } catch (err) {
      return sendJson(res, err.status || 500, { success: false, error: err.code || 'DOCUMENT_REVIEW_FAILED', message: err.message });
    }
  }

  // The bytes of one document for an administrator.
  const adminDocFile = pathname.match(/^\/api\/admin\/documents\/([^/]+)\/file$/);
  if (adminDocFile && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const store = require('./repos/documentStore');
      const file = store.readAny(decodeURIComponent(adminDocFile[1]));
      if (!file) return sendJson(res, 404, { success: false, error: 'DOCUMENT_NOT_FOUND' });
      return sendDocumentBytes(res, file);
    } catch (err) {
      return sendJson(res, 500, { success: false, error: 'DOCUMENT_READ_FAILED' });
    }
  }

  // Overdue instalments: what the payment schedule says is late.
  if (pathname === '/api/admin/instalments/overdue' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const instalments = require('./repos/instalmentsRepo');
      const rows = instalments.listOverdue(200);
      return sendJson(res, 200, { success: true, data: rows, summary: instalments.summary(rows) });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: 'INSTALMENTS_READ_FAILED' });
    }
  }

  const instalmentAlertMatch = pathname.match(/^\/api\/admin\/instalments\/([^/]+)\/alert$/);
  if (instalmentAlertMatch && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'instalments.alert'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    const instalments = require('./repos/instalmentsRepo');
    const raised = instalments.raiseAlert({
      id: decodeURIComponent(instalmentAlertMatch[1]),
      actorUserId: adminUser.id,
      actorRole: adminUser.role
    });
    if (!raised) return sendJson(res, 404, { success: false, error: 'NOT_FOUND' });
    return sendJson(res, 200, { success: true, data: raised });
  }

  // Follow-up tasks the sales desk owes, read from crm_followups.
  if (pathname === '/api/admin/followups' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const followups = require('./repos/followupsRepo');
      const list = followups.listFollowups({ limit: 200 });
      return sendJson(res, 200, { success: true, data: list, summary: followups.summary(list) });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: 'FOLLOWUPS_READ_FAILED' });
    }
  }

  const followupCompleteMatch = pathname.match(/^\/api\/admin\/followups\/([^/]+)\/complete$/);
  if (followupCompleteMatch && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'followups.complete'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    const followups = require('./repos/followupsRepo');
    const body = await parseJsonBody(req);
    const done = followups.completeFollowup({
      id: decodeURIComponent(followupCompleteMatch[1]),
      actorUserId: adminUser.id,
      note: body && typeof body.note === 'string' ? body.note.slice(0, 500) : null
    });
    if (!done) return sendJson(res, 404, { success: false, error: 'NOT_FOUND' });
    return sendJson(res, 200, { success: true, data: done });
  }

  // The reconciliation list itself, read from reconciliation_cases.
  if (pathname === '/api/admin/profits/reconciliation' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const money = require('./repos/moneyRepo');
      return sendJson(res, 200, { success: true, data: money.listReconciliationCases() });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: 'RECONCILIATION_READ_FAILED' });
    }
  }

  // Writing off a reconciliation difference is the Super Admin's decision too, and
  // with no ceiling the audit row is the whole safeguard: who, how much, when.
  const writeOffMatch = pathname.match(/^\/api\/admin\/profits\/reconciliation\/([^/]+)\/write-off$/);
  if (writeOffMatch && req.method === 'POST') {
    const approver = requireAdminContext(req, res);
    if (!approver) return;
    try { uiVisibilityRepo.requireCapability(approver, 'reconciliation.writeoff'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }

    const money = require('./repos/moneyRepo');
    const caseId = decodeURIComponent(writeOffMatch[1]);
    try {
      const body = await parseJsonBody(req);
      const note = body && typeof body.note === 'string' ? body.note.slice(0, 500) : null;
      const written = money.writeOffReconciliation({ caseId, actorUserId: approver.id, actorRole: approver.role, note });
      if (!written) return sendJson(res, 404, { success: false, error: 'NOT_FOUND' });
      return sendJson(res, 200, { success: true, data: written });
    } catch (err) {
      return sendJson(res, 409, { success: false, error: err.message });
    }
  }

  // Approving a company contract is the Super Admin's decision. In this system the
  // top administrator is the active user with role 'admin': it is the only role
  // requireAdminContext admits, and the super_admin row in the roles table has no
  // holder and no route behind it.
  const approveAgreementMatch = pathname.match(/^\/api\/admin\/companies\/agreements\/([^/]+)\/approve$/);
  if (approveAgreementMatch && req.method === 'POST') {
    const approver = requireAdminContext(req, res);
    if (!approver) return;
    try { uiVisibilityRepo.requireCapability(approver, 'agreements.approve'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    const companies = require('./repos/companiesRepo');
    const agreementId = decodeURIComponent(approveAgreementMatch[1]);
    const agreement = companies.getAgreement(agreementId);
    if (!agreement) return sendJson(res, 404, { success: false, error: 'NOT_FOUND' });
    try {
      const approved = companies.approveAgreement(agreementId, {
        actorUserId: approver.id,
        note: 'اعتماد عقد الشركة من مدير النظام الأعلى'
      });
      return sendJson(res, 200, { success: true, data: approved });
    } catch (err) {
      // Two active agreements may not share a scope and window; the database
      // enforces that itself. Its sentence is a SQLite message, so the route
      // answers with a code the page can put into the reader's language.
      const raw = String((err && err.message) || '');
      if (raw.indexOf('overlapping active agreement') !== -1) {
        return sendJson(res, 409, { success: false, error: 'AGREEMENT_OVERLAP', message: 'توجد اتفاقية سارية لنفس النطاق في نفس الفترة' });
      }
      if (raw.indexOf('AGREEMENT_NOT_SIGNED') !== -1) {
        return sendJson(res, 409, { success: false, error: 'AGREEMENT_NOT_SIGNED', message: 'الاتفاقية غير موقعة، ولا يمكن تفعيلها قبل تسجيل توقيعها' });
      }
      return sendJson(res, 409, { success: false, error: raw });
    }
  }

  const activityMatch = pathname.match(/^\/api\/admin\/requests\/([^/]+)\/activity$/);
  if (activityMatch && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    const crm = require('./repos/crmRepo');
    const requestId = decodeURIComponent(activityMatch[1]);
    // crmRepo's row, not the shaped one: the shaped request renames its status.
    const request = crm.getRequest(requestId);
    if (!request) return sendJson(res, 404, { success: false, error: 'NOT_FOUND' });
    try {
      const body = await parseJsonBody(req);
      const kind = body && body.kind === 'message' ? 'message' : 'call';
      const note = body && typeof body.note === 'string' ? body.note.slice(0, 500) : null;
      // The activity belongs to whoever holds the request; an unassigned request
      // is logged against the admin who recorded the contact.
      const assignee = crm.getAssignee(request.id);
      const activity = crm.logActivity({
        requestId: request.id,
        employeeUserId: (assignee && assignee.employee_user_id) || adminUser.id,
        kind, direction: 'outbound', notes: note
      });
      // A logged contact is the qualifying action: the request moves to contacted
      // and its first-response clock is met, both written to the database.
      if (request.status === 'new' || request.status === 'assigned') {
        crm.updateRequest(request.id, { status: 'contacted' }, { actorUserId: adminUser.id, note: note || 'إجراء تأهيلي من ملف الطلب' });
      }
      crm.completeSla(request.id, 'first_response_2h');
      return sendJson(res, 200, { success: true, data: activity });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  const manualAssignMatch = pathname.match(/^\/api\/admin\/requests\/([^/]+)\/assign$/);
  if (manualAssignMatch && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'requests.assign'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    const crm = require('./repos/crmRepo');
    const requestId = decodeURIComponent(manualAssignMatch[1]);
    if (!db.getRequestById(requestId)) return sendJson(res, 404, { success: false, error: 'NOT_FOUND' });
    try {
      const body = await parseJsonBody(req);
      const employeeUserId = body && (body.employeeUserId || body.employee_user_id);
      if (!employeeUserId) return sendJson(res, 400, { success: false, error: 'EMPLOYEE_REQUIRED' });
      const assignment = crm.assignRequest({ requestId, employeeUserId, assignedByUserId: adminUser.id, reason: (body && body.reason) || 'إسناد يدوي من لوحة الطلبات' });
      return sendJson(res, 200, { success: true, data: assignment });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  // 7m4. Who is working the requests right now, read from the tables that know.
  if (pathname === '/api/admin/workforce' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    const snap = workforceRepo.snapshot();
    // Who is on the desk is read from the tables, but the install plants the
    // first sales employees itself, so the card needs to know how many of the
    // people it lists came from that seed rather than from a real hire.
    try {
      // A row is demo only when the seeding code flagged it. Nothing here reads
      // a timestamp: a row a real user created is never labelled demo.
      const countSeeded = (table, joinSql) => {
        try {
          const total = db.db.prepare('SELECT COUNT(*) AS c FROM ' + table).get().c;
          const seeded = joinSql
            ? db.db.prepare('SELECT COUNT(*) AS c ' + joinSql).get().c
            : db.db.prepare('SELECT COUNT(*) AS c FROM ' + table + ' WHERE is_demo = 1').get().c;
          return { seeded, total };
        } catch (_) { return { seeded: 0, total: 0 }; }
      };
      // A sales employee is planted when the login behind it was planted.
      snap.seeded = {
        salesEmployees: countSeeded('sales_employees', 'FROM sales_employees e JOIN users u ON u.id = e.user_id WHERE u.is_demo = 1'),
        staffProfiles: countSeeded('staff_profiles'),
        users: countSeeded('users')
      };
    } catch (_) { snap.seeded = null; }
    return sendJson(res, 200, { success: true, data: snap });
  }

  // 7n. A signed contract scan, uploaded by an administrator.
  if (pathname === '/api/admin/contracts/upload' && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'contracts.upload'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    try {
      const body = await parseJsonBody(req);
      const raw = String((body && (body.data || body.file)) || '');
      if (!raw) return sendJson(res, 400, { success: false, error: 'NO_FILE' });
      const matches = raw.match(/^data:([A-Za-z0-9.+\/-]+);base64,(.+)$/);
      if (!matches) return sendJson(res, 400, { success: false, error: 'INVALID_FILE_DATA' });
      const mime = matches[1].toLowerCase();
      const allowed = { 'application/pdf': '.pdf', 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
      const ext = allowed[mime];
      if (!ext) return sendJson(res, 400, { success: false, error: 'UNSUPPORTED_FILE_TYPE' });
      const buffer = Buffer.from(matches[2], 'base64');
      if (!buffer.length) return sendJson(res, 400, { success: false, error: 'EMPTY_FILE' });
      if (buffer.length > 10 * 1024 * 1024) return sendJson(res, 400, { success: false, error: 'FILE_TOO_LARGE' });
      const file = uploadStore.save('contract', (body && body.filename) || 'contract-scan', ext, buffer);
      return sendJson(res, 201, { success: true, ...file });
    } catch (err) {
      if (err.status && String(err.code).startsWith('UPLOAD_')) return sendJson(res, err.status, { success: false, error: err.code });
      return sendJson(res, 500, { success: false, error: err.message });
    }
  }

  // 7o. Contracts: one per booking, signed by an uploaded scan or in the app.
  if (pathname === '/api/admin/contracts' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      const contracts = db.contractsRepo.listContracts({
        status: url.searchParams.get('status') || undefined,
        companyId: url.searchParams.get('companyId') || undefined,
        method: url.searchParams.get('method') || undefined,
        q: url.searchParams.get('q') || undefined
      });
      return sendJson(res, 200, { success: true, count: contracts.length, contracts });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err.message });
    }
  }

  const adminBookingContractMatch = pathname.match(/^\/api\/admin\/bookings\/([^/]+)\/contract$/);
  if (adminBookingContractMatch && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    const contract = db.contractsRepo.getContractByBooking(decodeURIComponent(adminBookingContractMatch[1]));
    if (!contract) return sendJson(res, 404, { success: false, error: 'CONTRACT_NOT_FOUND' });
    return sendJson(res, 200, { success: true, contract });
  }

  if (adminBookingContractMatch && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const body = await parseJsonBody(req);
      const contract = db.contractsRepo.ensureContract(decodeURIComponent(adminBookingContractMatch[1]), body || {});
      return sendJson(res, 201, { success: true, contract });
    } catch (err) {
      const status = err && err.status ? err.status : 400;
      return sendJson(res, status, { success: false, error: err.message });
    }
  }

  // The closing queue: the bookings the administrator may close, the ones already
  // closed, and the rest still waiting on money or a signature. Reading it also
  // delivers any notice that an earlier path could not write.
  if (pathname === '/api/admin/bookings/closing' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const queue = db.bookingsRepo.closingQueue();
      for (const item of queue.ready) { try { db.bookingsRepo.notifyReadyToClose(item.id); } catch (_) {} }
      return sendJson(res, 200, { success: true, data: queue });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err.message });
    }
  }

  // The administrator closes a booking. The repository checks both conditions,
  // so this route cannot close anything that is not paid in full and signed.
  const adminBookingCompleteMatch = pathname.match(/^\/api\/admin\/bookings\/([^/]+)\/complete$/);
  if (adminBookingCompleteMatch && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'bookings.complete'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    try {
      const body = await parseJsonBody(req).catch(() => ({}));
      const result = db.bookingsRepo.completeBooking(decodeURIComponent(adminBookingCompleteMatch[1]), adminUser, (body && body.reason) || null);
      return sendJson(res, 200, { success: true, booking: result.booking, state: result.state });
    } catch (err) {
      const status = err && err.status ? err.status : 400;
      const payload = { success: false, error: (err && err.code) || (err && err.message) };
      if (err && err.state) {
        Object.assign(payload, {
          paid_piastres: err.state.paid_piastres, due_piastres: err.state.due_piastres,
          remaining_piastres: err.state.remaining_piastres, contract_signed: err.state.contract_signed,
          contract_number: err.state.contract_number, completed_at: err.state.completed_at
        });
      }
      return sendJson(res, status, payload);
    }
  }

  const adminContractMatch = pathname.match(/^\/api\/admin\/contracts\/([^/]+)$/);
  if (adminContractMatch && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    const contract = db.contractsRepo.getContract(decodeURIComponent(adminContractMatch[1]));
    if (!contract) return sendJson(res, 404, { success: false, error: 'CONTRACT_NOT_FOUND' });
    return sendJson(res, 200, { success: true, contract });
  }

  const adminContractSendMatch = pathname.match(/^\/api\/admin\/contracts\/([^/]+)\/send$/);
  if (adminContractSendMatch && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'contracts.send'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    try {
      const contract = db.contractsRepo.markSent(decodeURIComponent(adminContractSendMatch[1]));
      return sendJson(res, 200, { success: true, contract });
    } catch (err) {
      const status = err && err.status ? err.status : 400;
      return sendJson(res, status, { success: false, error: err.message });
    }
  }

  const adminContractSignMatch = pathname.match(/^\/api\/admin\/contracts\/([^/]+)\/sign$/);
  if (adminContractSignMatch && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'contracts.sign'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    try {
      const body = await parseJsonBody(req);
      const contract = db.contractsRepo.signContract(decodeURIComponent(adminContractSignMatch[1]),
        Object.assign({}, body || {}, { actorUserId: adminUser.id, actorRole: adminUser.role || null }));
      return sendJson(res, 200, { success: true, contract });
    } catch (err) {
      const status = err && err.status ? err.status : 400;
      return sendJson(res, status, { success: false, error: err.message });
    }
  }

  const adminContractVersionMatch = pathname.match(/^\/api\/admin\/contracts\/([^/]+)\/versions$/);
  if (adminContractVersionMatch && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'contracts.versions'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    try {
      const body = await parseJsonBody(req);
      const contract = db.contractsRepo.addVersion(decodeURIComponent(adminContractVersionMatch[1]), body || {});
      return sendJson(res, 201, { success: true, contract });
    } catch (err) {
      const status = err && err.status ? err.status : 400;
      return sendJson(res, status, { success: false, error: err.message });
    }
  }

  const adminContractCancelMatch = pathname.match(/^\/api\/admin\/contracts\/([^/]+)\/cancel$/);
  if (adminContractCancelMatch && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'contracts.cancel'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    try {
      const body = await parseJsonBody(req);
      const contract = db.contractsRepo.cancelContract(decodeURIComponent(adminContractCancelMatch[1]), body && body.note);
      return sendJson(res, 200, { success: true, contract });
    } catch (err) {
      const status = err && err.status ? err.status : 400;
      return sendJson(res, status, { success: false, error: err.message });
    }
  }

  // The control center's drill-down reads one record by id: a company, a person
  // (employee or customer), or a request. A missing id answers 404 so the page
  // says the record is not in the database instead of showing another row.
  const recordDetailMatch = pathname.match(/^\/api\/admin\/records\/(company|person|request|geo)\/([^/]+)$/);
  if (recordDetailMatch && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    const kind = recordDetailMatch[1];
    const id = decodeURIComponent(recordDetailMatch[2]);
    try {
      if (kind === 'company') {
        const row = db.getCompanyById(id);
        if (!row) return sendJson(res, 404, { success: false, error: 'NOT_FOUND', message: 'No company row with this id' });
        return sendJson(res, 200, { success: true, kind: 'company', record: row });
      }
      if (kind === 'person') {
        const row = db.getUserById(id);
        if (!row) return sendJson(res, 404, { success: false, error: 'NOT_FOUND', message: 'No user row with this id' });
        return sendJson(res, 200, { success: true, kind: 'person', record: row });
      }
      if (kind === 'request') {
        const row = db.getRequestById(id);
        if (!row) return sendJson(res, 404, { success: false, error: 'NOT_FOUND', message: 'No request row with this id' });
        return sendJson(res, 200, { success: true, kind: 'request', record: row });
      }
      const rows = db.getCustomersByGovernorate();
      return sendJson(res, 200, { success: true, kind: 'geo', rows, total: rows.reduce((a, r) => a + r.customers, 0) });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: 'RECORD_DETAIL_FAILED', message: err.message });
    }
  }

  if (pathname === '/api/admin/users' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    return sendJson(res, 200, { success: true, ...db.getAdminUsersOverview() });
  }

  if (pathname === '/api/admin/users' && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'users.create'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    // Sabry's rule: creating an account is an explicit grant, not a default. No
    // flag means no creation, whatever else this administrator may do.
    if (!db.canCreateAccounts(adminUser)) {
      return sendJson(res, 403, { success: false, error: 'ACCOUNT_CREATION_NOT_GRANTED',
        message: 'إنشاء الحسابات صلاحية تُمنح من مدير النظام الأعلى، ولا تُفترض لأي حساب إداري.' });
    }
    try {
      const body = await parseJsonBody(req);
      // A delegated administrator's account lands pending, in the queue the Super
      // Admin already reviews. The Super Admin's own creation lands active. The
      // status is decided here, never taken from the request body.
      const creationStatus = adminUser.role === 'super_admin' ? 'active' : 'pending_review';
      const user = db.adminCreateUser(Object.assign({}, body || {}, { status: creationStatus }), adminUser);
      return sendJson(res, 201, { success: true, user: buildSafeUserPayload(user) });
    } catch (err) {
      const code = (err.message === 'PHONE_EXISTS' || err.message === 'EMAIL_EXISTS') ? 409 : 400;
      return sendJson(res, code, { success: false, error: err.message });
    }
  }

  // A bulk status change is the same decision as the single-account one, applied to
  // a list: every account goes through adminUpdateUserStatus, so each row gets its
  // own audit entry, and the batch leaves one summary entry behind.
  // ==================== THE GRANT STORE ====================
  // Reading and changing grants is the Super Admin's alone: the store is what his
  // rule is made of, so handing it out would make the rule ordinary. Nothing here
  // grants anything at creation, and applying a set is one account at a time.
  // The one list of capabilities, with the words a reviewer needs and whether a
  // grant can ever hand it out. A screen that offered a reserved capability would be
  // offering something the server refuses.
  if (pathname === '/api/admin/permissions/capabilities' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    if (adminUser.role !== 'super_admin') return sendJson(res, 403, { success: false, error: 'SUPER_ADMIN_REQUIRED' });
    const vis = require('./uiVisibilityRepo');
    const list = Object.keys(vis.CAPABILITIES).sort().map((name) => ({
      name,
      description: vis.CAPABILITIES[name],
      reserved: vis.SUPER_ADMIN_ONLY_CAPABILITIES.has(name),
      group: name.split('.')[0]
    }));
    return sendJson(res, 200, { success: true, capabilities: list });
  }

  if (pathname === '/api/admin/permissions/sets' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    if (adminUser.role !== 'super_admin') return sendJson(res, 403, { success: false, error: 'SUPER_ADMIN_REQUIRED' });
    return sendJson(res, 200, { success: true, sets: require('./permissionsRepo').listSets() });
  }

  const setItemsMatch = pathname.match(/^\/api\/admin\/permissions\/sets\/([^/]+)\/items$/);
  if (setItemsMatch && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    if (adminUser.role !== 'super_admin') return sendJson(res, 403, { success: false, error: 'SUPER_ADMIN_REQUIRED' });
    const perms = require('./permissionsRepo');
    let b = {};
    try { b = (await parseJsonBody(req)) || {}; } catch (_) { b = {}; }
    try {
      const out = perms.updateSetItems({ setId: decodeURIComponent(setItemsMatch[1]), capabilities: b.capabilities || [], actorUserId: adminUser.id });
      db.recordAuditLog({ actorUserId: adminUser.id, actorRole: adminUser.role, targetUserId: null,
        action: 'PERMISSION_SET_EDITED', details: { set_id: out.set.id, capabilities: out.set.capabilities } });
      return sendJson(res, 200, { success: true, set: out.set });
    } catch (err) {
      return sendJson(res, err.code === 'SET_NOT_FOUND' ? 404 : 400, { success: false, error: err.code || err.message });
    }
  }

  const applySetMatch = pathname.match(/^\/api\/admin\/permissions\/sets\/([^/]+)\/apply$/);
  if (applySetMatch && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    if (adminUser.role !== 'super_admin') return sendJson(res, 403, { success: false, error: 'SUPER_ADMIN_REQUIRED' });
    const perms = require('./permissionsRepo');
    let b = {};
    try { b = (await parseJsonBody(req)) || {}; } catch (_) { b = {}; }
    if (!b.user_id) return sendJson(res, 400, { success: false, error: 'USER_REQUIRED' });
    try {
      const out = perms.applySetToUser({ userId: b.user_id, setId: decodeURIComponent(applySetMatch[1]), actorUserId: adminUser.id });
      db.recordAuditLog({ actorUserId: adminUser.id, actorRole: adminUser.role, targetUserId: b.user_id,
        action: 'PERMISSION_SET_APPLIED', details: { set_id: out.set_id, granted: out.granted } });
      return sendJson(res, 200, { success: true, result: out, grants: perms.listGrants(b.user_id) });
    } catch (err) {
      return sendJson(res, err.code === 'SET_NOT_FOUND' ? 404 : 400, { success: false, error: err.code || err.message });
    }
  }

  if (pathname === '/api/admin/permissions/grants' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    if (adminUser.role !== 'super_admin') return sendJson(res, 403, { success: false, error: 'SUPER_ADMIN_REQUIRED' });
    const userId = searchParams.get('user_id');
    if (!userId) return sendJson(res, 400, { success: false, error: 'USER_REQUIRED' });
    return sendJson(res, 200, { success: true, grants: require('./permissionsRepo').listGrants(userId) });
  }

  if (pathname === '/api/admin/permissions/grants' && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    if (adminUser.role !== 'super_admin') return sendJson(res, 403, { success: false, error: 'SUPER_ADMIN_REQUIRED' });
    const perms = require('./permissionsRepo');
    let b = {};
    try { b = (await parseJsonBody(req)) || {}; } catch (_) { b = {}; }
    if (!b.user_id || !b.capability) return sendJson(res, 400, { success: false, error: 'USER_AND_CAPABILITY_REQUIRED' });
    if (!uiVisibilityRepo.isKnownCapability(b.capability)) return sendJson(res, 400, { success: false, error: 'UNKNOWN_CAPABILITY' });
    try {
      const out = perms.grant({ userId: b.user_id, capability: b.capability, scope: b.scope || null, grantedByUserId: adminUser.id });
      db.recordAuditLog({ actorUserId: adminUser.id, actorRole: adminUser.role, targetUserId: b.user_id,
        action: 'PERMISSION_GRANTED', details: { capability: b.capability, scope: b.scope || null, already: out.already } });
      return sendJson(res, out.already ? 200 : 201, { success: true, grants: perms.listGrants(b.user_id) });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.code || err.message });
    }
  }

  if (pathname === '/api/admin/permissions/grants/revoke' && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    if (adminUser.role !== 'super_admin') return sendJson(res, 403, { success: false, error: 'SUPER_ADMIN_REQUIRED' });
    const perms = require('./permissionsRepo');
    let b = {};
    try { b = (await parseJsonBody(req)) || {}; } catch (_) { b = {}; }
    if (!b.user_id || !b.capability) return sendJson(res, 400, { success: false, error: 'USER_AND_CAPABILITY_REQUIRED' });
    try {
      perms.revoke({ userId: b.user_id, capability: b.capability, scope: b.scope || null, revokedByUserId: adminUser.id });
      db.recordAuditLog({ actorUserId: adminUser.id, actorRole: adminUser.role, targetUserId: b.user_id,
        action: 'PERMISSION_REVOKED', details: { capability: b.capability } });
      return sendJson(res, 200, { success: true, grants: perms.listGrants(b.user_id) });
    } catch (err) {
      return sendJson(res, err.code === 'GRANT_NOT_FOUND' ? 404 : 400, { success: false, error: err.code || err.message });
    }
  }

  // The creation grant. Only the Super Admin sets it, on one administrator at a
  // time, and it is a separate thing from approving an account: approving one
  // makes it usable, it never hands it the right to create others.
  const creationGrantMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/creation-permission$/);
  if (creationGrantMatch && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    if (adminUser.role !== 'super_admin') {
      return sendJson(res, 403, { success: false, error: 'SUPER_ADMIN_REQUIRED',
        message: 'منح صلاحية إنشاء الحسابات قرار مدير النظام الأعلى وحده.' });
    }
    let b = {};
    try { b = (await parseJsonBody(req)) || {}; } catch (_) { b = {}; }
    if (typeof b.can_create !== 'boolean') {
      return sendJson(res, 400, { success: false, error: 'CAN_CREATE_REQUIRED' });
    }
    try {
      const updated = db.setAccountCreationPermission(decodeURIComponent(creationGrantMatch[1]), b.can_create, adminUser);
      return sendJson(res, 200, { success: true, user: buildSafeUserPayload(updated) });
    } catch (err) {
      const code = err.message;
      const status = code === 'USER_NOT_FOUND' ? 404 : (code === 'SUPER_ADMIN_REQUIRED' ? 403 : 400);
      return sendJson(res, status, { success: false, error: code });
    }
  }

  if (pathname === '/api/admin/users/bulk' && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'users.status'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    const actions = { activate: 'active', suspend: 'suspended', restrict: 'restricted' };
    try {
      const body = await parseJsonBody(req);
      const ids = Array.isArray(body && body.ids) ? body.ids.slice(0, 200) : [];
      const status = actions[body && body.action];
      if (!ids.length) return sendJson(res, 400, { success: false, error: 'NO_ACCOUNTS_SELECTED' });
      if (!status) return sendJson(res, 400, { success: false, error: 'INVALID_ACTION' });
      const reason = body && typeof body.reason === 'string' ? body.reason.slice(0, 300) : '';
      let affected = 0, skipped = 0, missing = 0;
      for (const rawId of ids) {
        const target = db.getUserById(String(rawId));
        if (!target) { missing++; continue; }
        // A Super Admin account is never changed by a batch, and nobody changes
        // their own status in one.
        if (target.role === 'super_admin' || target.id === adminUser.id) { skipped++; continue; }
        try { db.adminUpdateUserStatus(target.id, status, reason, adminUser); affected++; }
        catch (err) { skipped++; }
      }
      db.recordAuditLog({
        actorUserId: adminUser.id, actorRole: adminUser.role, action: 'ADMIN_BULK_USER_STATUS',
        details: { action: body.action, status, requested: ids.length, affected, skipped, missing, reason }
      });
      return sendJson(res, 200, { success: true, affected, skipped, missing, requested: ids.length });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: 'BULK_STATUS_FAILED' });
    }
  }

  const admUserStatusMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/status$/);
  if (admUserStatusMatch && req.method === 'PATCH') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'users.status'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    try {
      const body = await parseJsonBody(req);
      const user = db.adminUpdateUserStatus(decodeURIComponent(admUserStatusMatch[1]), body.status, body.reason || '', adminUser);
      return sendJson(res, 200, { success: true, user: buildSafeUserPayload(user) });
    } catch (err) {
      return sendJson(res, err.message === 'USER_NOT_FOUND' ? 404 : 400, { success: false, error: err.message });
    }
  }

  const admUserRoleMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/role$/);
  if (admUserRoleMatch && req.method === 'PATCH') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'users.role'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    try {
      const body = await parseJsonBody(req);
      const user = db.adminUpdateUserRole(decodeURIComponent(admUserRoleMatch[1]), body.role, body.reason || '', adminUser);
      return sendJson(res, 200, { success: true, user: buildSafeUserPayload(user) });
    } catch (err) {
      if (err.message === 'SUPER_ADMIN_ASSIGNMENT_RESTRICTED') {
        return sendJson(res, 403, { success: false, error: err.message, message: 'تعيين مدير النظام الأعلى يتم بقرار موثّق، لا من شاشة تغيير الصلاحية' });
      }
      return sendJson(res, err.message === 'USER_NOT_FOUND' ? 404 : 400, { success: false, error: err.message });
    }
  }

  const admUserResetPwMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/reset-password$/);
  if (admUserResetPwMatch && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'users.reset_password'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }

    try {
      const body = await parseJsonBody(req);
      db.adminResetUserPassword(decodeURIComponent(admUserResetPwMatch[1]), body.newPassword, adminUser);
      return sendJson(res, 200, { success: true });
    } catch (err) {
      return sendJson(res, err.message === 'USER_NOT_FOUND' ? 404 : 400, { success: false, error: err.message });
    }
  }

  if (pathname === '/api/admin/requests/overview' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      return sendJson(res, 200, Object.assign({ success: true }, db.getAdminRequestsOverview()));
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err.message });
    }
  }

  if (pathname === '/api/admin/sales/overview' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      return sendJson(res, 200, Object.assign({ success: true }, db.getAdminSalesOverview()));
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err.message });
    }
  }

  // The employee requests queue the sales workspace shows. The page has a list
  // and an Approve / Reject pair; there is no create control on it, so there is
  // no create route here.
  if (pathname === '/api/admin/employee-requests' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const rows = db.listEmployeeRequests();
      return sendJson(res, 200, { success: true, count: rows.length, data: rows });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err.message });
    }
  }

  // The permission requests employees file from their own page. The admin side
  // gets a list and a decision; nothing here writes roles.permissions_json,
  // because granting the permission is a decision the owner has not made.
  if (pathname === '/api/admin/permission-requests' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      try { uiVisibilityRepo.requireCapability(adminUser, 'permissions.queue.read'); }
      catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
      const hiddenRows = uiVisibilityRepo.hiddenScopesFor(adminUser.id, 'permissions.request.read');
      const data = accountsPortal.permissionRequestsQueue(adminUser, {
        status: url.searchParams.get('status') || 'all',
        source: url.searchParams.get('source') || 'all',
        q: url.searchParams.get('q') || '',
        page: url.searchParams.get('page') || 1,
        limit: url.searchParams.get('limit') || 10
      });
      if (hiddenRows.length) {
        data.rows = data.rows.filter((row) => hiddenRows.indexOf(row.raw_id) === -1 && hiddenRows.indexOf(row.id) === -1);
        data.total = data.rows.length;
        data.pages = 1;
        data.hidden_rows = hiddenRows.length;
      }
      return sendJson(res, 200, { success: true, count: data.rows.length, data });
    } catch (err) { return accountsFailure(res, err); }
  }

  if (pathname === '/api/admin/permission-grants' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      return sendJson(res, 200, { success: true, data: accountsPortal.permissionGrantsBoard(adminUser, { user_id: url.searchParams.get('user_id') || '' }) });
    } catch (err) { return accountsFailure(res, err); }
  }

  const grantRevoke = pathname.match(/^\/api\/admin\/permission-grants\/([^/]+)\/revoke$/);
  if (grantRevoke && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'permissions.revoke'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    let body = {};
    try { body = await parseJsonBody(req); } catch (err) { return sendJson(res, 400, { success: false, error: 'BAD_JSON' }); }
    try {
      const row = accountsPortal.revokePermissionGrant(adminUser, decodeURIComponent(grantRevoke[1]), body || {});
      db.recordAuditLog({
        actorUserId: adminUser.id,
        actorRole: adminUser.role,
        action: 'PERMISSION_GRANT_REVOKED',
        details: { grant_id: row.id, user_id: row.user_id, permission_key: row.permission_key }
      });
      return sendJson(res, 200, { success: true, data: row });
    } catch (err) { return accountsFailure(res, err); }
  }

  const permReqDecide = pathname.match(/^\/api\/admin\/permission-requests\/([^/]+)\/decide$/);
  if (permReqDecide && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    const decideId = decodeURIComponent(permReqDecide[1]);
    try { uiVisibilityRepo.requireCapability(adminUser, 'permissions.decide'); uiVisibilityRepo.requireCapability(adminUser, 'permissions.request.read', decideId); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    let body = {};
    try { body = await parseJsonBody(req); } catch (err) { return sendJson(res, 400, { success: false, error: 'BAD_JSON' }); }
    try {
      const row = accountsPortal.decidePermissionRequest(adminUser, decodeURIComponent(permReqDecide[1]), body || {});
      db.recordAuditLog({
        actorUserId: adminUser.id,
        actorRole: adminUser.role,
        action: 'PERMISSION_REQUEST_' + String(row.status).toUpperCase(),
        details: { request_id: row.raw_id, reference: row.id, note: row.decision_note }
      });
      return sendJson(res, 200, { success: true, data: row });
    } catch (err) { return accountsFailure(res, err); }
  }

  const empReqDecide = pathname.match(/^\/api\/admin\/employee-requests\/([^/]+)\/decide$/);
  if (empReqDecide && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    let body = {};
    try { body = await parseJsonBody(req); } catch (err) { return sendJson(res, 400, { success: false, error: 'BAD_JSON' }); }
    const decision = body && body.decision;
    const note = body && body.note ? String(body.note) : null;
    if (decision !== 'approved' && decision !== 'rejected') {
      return sendJson(res, 400, { success: false, error: 'DECISION_INVALID' });
    }
    try {
      const row = db.decideEmployeeRequest(decodeURIComponent(empReqDecide[1]), decision, note, adminUser.id);
      db.recordAuditLog({
        actorUserId: adminUser.id,
        actorRole: adminUser.role,
        action: 'EMPLOYEE_REQUEST_' + decision.toUpperCase(),
        details: { request_id: row.id, employee_id: row.employee_id, note }
      });
      return sendJson(res, 200, { success: true, data: row });
    } catch (err) {
      if (err.code === 'REQUEST_NOT_FOUND') return sendJson(res, 404, { success: false, error: 'REQUEST_NOT_FOUND' });
      if (err.code === 'DECISION_INVALID') return sendJson(res, 400, { success: false, error: 'DECISION_INVALID' });
      return sendJson(res, 500, { success: false, error: err.message });
    }
  }

  if (pathname === '/api/admin/companies' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    const companies = db.getAdminCompanies();
    return sendJson(res, 200, { success: true, count: companies.length, data: companies });
  }

  if (pathname === '/api/admin/payments/overview' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      return sendJson(res, 200, Object.assign({ success: true }, db.getAdminPaymentsOverview()));
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err.message });
    }
  }

  // A linked correction: the ledger is append-only, so a correction is a new row
  // pointing at the payment it corrects, and the payment keeps its own amount.
  // The screen labels this action Super Admin, so the route holds the same line
  // and the capability lets one person be denied the control and the route.
  const paymentCorrectionMatch = pathname.match(/^\/api\/admin\/payments\/transactions\/([^/]+)\/correction$/);
  if (paymentCorrectionMatch && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    if (adminUser.role !== 'super_admin') {
      return sendJson(res, 403, { success: false, error: 'SUPER_ADMIN_REQUIRED', message: 'Only the Super Admin may record a linked correction.' });
    }
    try { uiVisibilityRepo.requireCapability(adminUser, 'payments.correct'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    const money = require('./repos/moneyRepo');
    const paymentId = decodeURIComponent(paymentCorrectionMatch[1]);
    const payment = money.getPaymentById(paymentId);
    if (!payment) return sendJson(res, 404, { success: false, error: 'PAYMENT_NOT_FOUND' });
    let body = {};
    try { body = (await parseJsonBody(req)) || {}; } catch (_) { body = {}; }
    const reason = String(body.reason || '').trim();
    if (!reason) return sendJson(res, 400, { success: false, error: 'REASON_REQUIRED' });
    const corrected = Number(body.corrected_amount_piastres);
    if (!Number.isInteger(corrected) || corrected <= 0) {
      return sendJson(res, 400, { success: false, error: 'INVALID_AMOUNT' });
    }
    try {
      const row = money.createCorrection({
        paymentId, correctedAmountPiastres: corrected,
        reason: reason.slice(0, 500), createdByUserId: adminUser.id
      });
      try {
        require('./repos/opsRepo').recordActivity({
          actorUserId: adminUser.id, entityType: 'payment', entityId: paymentId,
          action: 'payment_correction_recorded',
          description: payment.amount_piastres + ' -> ' + corrected + ' piastres — ' + reason.slice(0, 200)
        });
      } catch (_) {}
      return sendJson(res, 201, { success: true, data: row });
    } catch (err) {
      return sendJson(res, 409, { success: false, error: err.message });
    }
  }

  // Resolving a financial dispute is the administrator's decision on money the
  // accounts portal opened. The dispute is closed, never deleted: the row keeps
  // who opened it and gains the resolution and the person who wrote it. The
  // payments screen's own writer asked for the Super Admin, so the route holds
  // that line too.
  const paymentDisputeResolve = pathname.match(/^\/api\/admin\/payments\/disputes\/([^/]+)\/resolve$/);
  if (paymentDisputeResolve && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    if (adminUser.role !== 'super_admin') {
      return sendJson(res, 403, { success: false, error: 'SUPER_ADMIN_REQUIRED', message: 'Only the Super Admin may resolve a financial dispute.' });
    }
    try { uiVisibilityRepo.requireCapability(adminUser, 'disputes.resolve'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    const money = require('./repos/moneyRepo');
    const disputeId = decodeURIComponent(paymentDisputeResolve[1]);
    const before = money.getDispute(disputeId);
    if (!before) return sendJson(res, 404, { success: false, error: 'DISPUTE_NOT_FOUND' });
    if (before.status !== 'open') return sendJson(res, 409, { success: false, error: 'DISPUTE_ALREADY_RESOLVED' });
    let body = {};
    try { body = (await parseJsonBody(req)) || {}; } catch (_) { body = {}; }
    const resolution = String(body.resolution || '').trim();
    if (!resolution) return sendJson(res, 400, { success: false, error: 'DISPUTE_RESOLUTION_REQUIRED' });
    try {
      const row = money.resolveDispute(disputeId, { resolution, resolvedByUserId: adminUser.id });
      try {
        require('./repos/opsRepo').recordActivity({
          actorUserId: adminUser.id, entityType: 'refund_dispute', entityId: disputeId,
          action: 'refund_dispute_resolved',
          description: 'Dispute on refund ' + before.refund_id + ' resolved: ' + resolution.slice(0, 200)
        });
      } catch (_) {}
      return sendJson(res, 200, { success: true, data: row });
    } catch (err) {
      return sendJson(res, 409, { success: false, error: err.message });
    }
  }

  // The writer for the «متأخر» state. It is a named step with its own route, so
  // the state has an author and a date: every instalment it moves records when it
  // moved, and the answer lists the rows it touched.
  if (pathname === '/api/admin/payments/instalments/mark-overdue' && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'instalments.mark_overdue'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    const money = require('./repos/moneyRepo');
    try {
      const result = money.markOverdueInstalments({});
      if (result.moved) {
        try {
          require('./repos/opsRepo').recordActivity({
            actorUserId: adminUser.id, entityType: 'payment_schedule', entityId: null,
            action: 'instalments_marked_overdue',
            description: result.moved + ' instalment(s) moved to overdue as of ' + result.as_of
          });
        } catch (_) {}
      }
      return sendJson(res, 200, { success: true, moved: result.moved, as_of: result.as_of, rows: result.rows });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err.message });
    }
  }

  if (pathname === '/api/admin/profits/overview' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      return sendJson(res, 200, Object.assign({ success: true }, db.getAdminProfitsOverview()));
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err.message });
    }
  }

  // An expense decision is the same shape as the other money decisions: an
  // active administrator, a capability the visibility rules can take away, and
  // a row that is still waiting on an answer. The route refuses an expense that
  // was already decided, so a second click cannot rewrite a recorded decision.
  const profitsExpenseDecision = pathname.match(/^\/api\/admin\/profits\/expenses\/([^/]+)\/decision$/);
  if (profitsExpenseDecision && req.method === 'POST') {
    const approver = requireAdminContext(req, res);
    if (!approver) return;
    try { uiVisibilityRepo.requireCapability(approver, 'expenses.approve'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    const money = require('./repos/moneyRepo');
    const expenseId = decodeURIComponent(profitsExpenseDecision[1]);
    const before = money.getExpense(expenseId);
    if (!before) return sendJson(res, 404, { success: false, error: 'NOT_FOUND' });
    if (before.status !== 'draft' && before.status !== 'pending_approval') {
      return sendJson(res, 409, { success: false, error: 'EXPENSE_ALREADY_DECIDED' });
    }
    try {
      const body = await parseJsonBody(req);
      const approved = Boolean(body && body.approved === true);
      const decided = money.decideExpense(expenseId, { approved, approvedByUserId: approver.id });
      try {
        require('./repos/opsRepo').recordActivity({
          actorUserId: approver.id, entityType: 'expense', entityId: expenseId,
          action: approved ? 'expense_approved' : 'expense_rejected',
          description: (approved ? 'Expense approved: ' : 'Expense rejected: ') + before.amount_piastres + ' piastres'
        });
      } catch (_) {}
      return sendJson(res, 200, { success: true, data: decided });
    } catch (err) {
      return sendJson(res, 409, { success: false, error: err.message });
    }
  }

  // Recording a payout: the administrator picks the employee, the period and the
  // commissions it draws on. The amount is the sum of the chosen items, so a
  // typed figure can never disagree with them, and each item is checked against
  // what is left of its own commission.
  if (pathname === '/api/admin/profits/payouts' && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'payouts.create'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    const commissionRepo = require('./repos/commissionRepo');
    try {
      const body = await parseJsonBody(req);
      const payout = commissionRepo.recordPayout({
        employeeUserId: body.employee_user_id || body.employeeUserId,
        periodStart: body.period_start || body.periodStart,
        periodEnd: body.period_end || body.periodEnd,
        items: body.items || []
      });
      try {
        require('./repos/opsRepo').recordActivity({
          actorUserId: adminUser.id, entityType: 'commission_payout', entityId: payout.id,
          action: 'payout_recorded',
          description: 'Payout recorded: ' + payout.total_piastres + ' piastres'
        });
      } catch (_) {}
      return sendJson(res, 200, { success: true, payout });
    } catch (err) {
      const code = err.code || err.message || 'PAYOUT_FAILED';
      const status = code === 'ACCRUAL_NOT_FOUND' || code === 'PAYOUT_NOT_FOUND' ? 404
        : (code === 'PAYOUT_EXCEEDS_ACCRUAL' || code === 'ACCRUAL_NOT_PAYABLE' || code === 'ACCRUAL_NOT_THIS_EMPLOYEE') ? 409 : 400;
      return sendJson(res, status, {
        success: false, error: code,
        remaining_piastres: err.remaining_piastres, status_of_accrual: err.status || null
      });
    }
  }

  // A draft payout that was not approved can be deleted. An approved or paid row
  // cannot, and the refusal names the state it is in.
  const profitsPayoutDelete = pathname.match(/^\/api\/admin\/profits\/payouts\/([^/]+)$/);
  if (profitsPayoutDelete && req.method === 'DELETE') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'payouts.delete'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    const commissionRepo = require('./repos/commissionRepo');
    try {
      const gone = commissionRepo.deleteDraftPayout(decodeURIComponent(profitsPayoutDelete[1]));
      try {
        require('./repos/opsRepo').recordActivity({
          actorUserId: adminUser.id, entityType: 'commission_payout', entityId: gone.id,
          action: 'payout_deleted',
          description: 'Draft payout deleted: ' + gone.total_piastres + ' piastres'
        });
      } catch (_) {}
      return sendJson(res, 200, { success: true, deleted: gone.id });
    } catch (err) {
      const code = err.code || err.message || 'PAYOUT_DELETE_FAILED';
      const status = code === 'PAYOUT_NOT_FOUND' ? 404 : 409;
      return sendJson(res, status, { success: false, error: code, state: err.status || null });
    }
  }

  // A commission payout decision. The payout table holds draft, approved and
  // paid, so the only decision it can record is the approval, and a second
  // click is refused instead of rewriting a recorded decision. The amount is
  // checked against what is left of the commission the payout draws from; the
  // remaining balance is computed from the rows, never stored.
  const profitsPayoutDecision = pathname.match(/^\/api\/admin\/profits\/payouts\/([^/]+)\/decision$/);
  if (profitsPayoutDecision && req.method === 'POST') {
    const approver = requireAdminContext(req, res);
    if (!approver) return;
    try { uiVisibilityRepo.requireCapability(approver, 'payouts.approve'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    const commissionRepo = require('./repos/commissionRepo');
    const payoutId = decodeURIComponent(profitsPayoutDecision[1]);
    const before = commissionRepo.getPayout(payoutId);
    if (!before) return sendJson(res, 404, { success: false, error: 'PAYOUT_NOT_FOUND' });
    if (before.status !== 'draft') return sendJson(res, 409, { success: false, error: 'PAYOUT_ALREADY_DECIDED' });
    const balance = commissionRepo.payoutBalance(before);
    if (Number(before.total_piastres) > balance.remaining_piastres) {
      return sendJson(res, 409, {
        success: false, error: 'PAYOUT_EXCEEDS_COMMISSION',
        remaining_piastres: balance.remaining_piastres, commission_piastres: balance.commission_piastres
      });
    }
    try {
      const approved = commissionRepo.approvePayout(payoutId, approver.id);
      try {
        require('./repos/opsRepo').recordActivity({
          actorUserId: approver.id, entityType: 'commission_payout', entityId: payoutId,
          action: 'payout_approved',
          description: 'Payout approved: ' + before.total_piastres + ' piastres of ' + balance.commission_piastres
        });
      } catch (_) {}
      const after = commissionRepo.payoutBalance(approved);
      return sendJson(res, 200, { success: true, payout: approved, remaining_piastres: after.remaining_piastres });
    } catch (err) {
      return sendJson(res, 409, { success: false, error: err.message });
    }
  }

  // Suspending or reactivating a company account is the administrator's
  // decision, and the companies table allows four states: active, suspended,
  // restricted, inactive. The page used to flip a row in localStorage and say
  // the company's status was updated.
  const companyStatusMatch = pathname.match(/^\/api\/admin\/companies\/([^/]+)\/status$/);
  if (companyStatusMatch && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'companies.status'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    const companies = require('./repos/companiesRepo');
    const companyId = decodeURIComponent(companyStatusMatch[1]);
    const before = companies.getCompany(companyId);
    if (!before) return sendJson(res, 404, { success: false, error: 'COMPANY_NOT_FOUND' });
    let body = {};
    try { body = (await parseJsonBody(req)) || {}; } catch (_) { body = {}; }
    const next = String(body.status || '').trim();
    const allowed = ['active', 'suspended', 'restricted', 'inactive'];
    if (allowed.indexOf(next) === -1) return sendJson(res, 400, { success: false, error: 'INVALID_STATUS' });
    if (next === before.status) return sendJson(res, 409, { success: false, error: 'STATUS_UNCHANGED' });
    try {
      const updated = companies.updateCompany(companyId, { status: next });
      try {
        require('./repos/opsRepo').recordActivity({
          actorUserId: adminUser.id, entityType: 'company', entityId: companyId,
          action: 'company_status_changed',
          description: before.status + ' -> ' + next + (body.reason ? ' — ' + String(body.reason).slice(0, 200) : '')
        });
      } catch (_) {}
      return sendJson(res, 200, { success: true, data: updated });
    } catch (err) {
      return sendJson(res, 409, { success: false, error: err.message });
    }
  }

  // Complaints. Eight rules were settled: two submitter kinds, four topics, four
  // categories, four statuses with only an administrator closing one, optional
  // booking and payment links, the fault decision recorded at closure, the fact
  // that only a closed complaint decided against the company may ever feed a
  // compliance score, and a first response due three calendar days after filing.
  // Two points are still open and are not guessed here: how the responsible
  // company is identified without a booking or payment link, and what counts as
  // the first response.
  if (pathname === '/api/admin/complaints' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    const complaints = require('./repos/complaintsRepo');
    const url = new URL(req.url, 'http://127.0.0.1');
    const list = complaints.listComplaints({
      status: url.searchParams.get('status') || null,
      companyId: url.searchParams.get('company_id') || null
    });
    return sendJson(res, 200, { success: true, data: list, summary: complaints.summary(list) });
  }

  if (pathname === '/api/admin/complaints' && req.method === 'POST') {
    // Sabry: a sales employee may record a complaint on a customer's or a company's
    // behalf. Recording only, so this is the one route they reach and it is the same
    // route the desk uses: the recorded-by is the session, on-behalf is true, and the
    // responsible company and the employee named are left to the desk, because the
    // fault decision is written at closure by someone who holds that capability.
    const sessionUser = getSessionUser(req);
    if (!sessionUser) return sendJson(res, 401, { success: false, error: 'AUTH_REQUIRED' });
    const isAdminCaller = ['admin', 'super_admin'].indexOf(sessionUser.role) !== -1;
    const isSalesCaller = ['sales_employee', 'sales_agent'].indexOf(sessionUser.role) !== -1;
    if (!isAdminCaller && !isSalesCaller) {
      return sendJson(res, 403, { success: false, error: 'COMPLAINT_RECORDER_NOT_ALLOWED',
        message: 'تسجيل الشكوى متاح للإدارة ولموظف المبيعات المصرح له.' });
    }
    if (isAdminCaller) {
      try { uiVisibilityRepo.requireCapability(sessionUser, 'complaints.record'); }
      catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    } else if (!require('./permissionsRepo').hasGrant(sessionUser.id, 'complaints.record')) {
      return sendJson(res, 403, { success: false, error: 'CAPABILITY_NOT_GRANTED',
        message: 'هذه الصلاحية لم تُمنح لهذا الحساب.' });
    }
    const recorder = sessionUser;
    const complaints = require('./repos/complaintsRepo');
    let b = {};
    try { b = (await parseJsonBody(req)) || {}; } catch (_) { b = {}; }
    try {
      const created = complaints.createComplaint({
        submitterKind: b.submitter_kind || b.submitterKind || null,
        submittedByPersonId: b.person_id || b.submitted_by_person_id || null,
        submittedByCompanyId: b.company_id || b.submitted_by_company_id || null,
        recordedByUserId: recorder.id,
        onBehalf: true,
        topic: b.topic || 'unspecified',
        category: b.category || null,
        details: b.details || null,
        bookingId: b.booking_id || null,
        paymentId: b.payment_id || null,
        // A sales employee does not name the company responsible or the employee at
        // fault: that is the desk's reading of the case, recorded by someone who holds
        // the capability for it.
        subjectCompanyId: isSalesCaller ? null : (b.subject_company_id || null),
        subjectEmployeeUserId: isSalesCaller ? null : (b.subject_employee_user_id || null),
        note: b.note || null
      });
      try {
        require('./repos/opsRepo').recordActivity({
          actorUserId: recorder.id, entityType: 'complaint', entityId: created.id,
          action: 'complaint_recorded', description: created.reference + ' (' + created.category + ')'
        });
      } catch (_) {}
      return sendJson(res, 201, { success: true, data: created });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.code || err.message });
    }
  }

  // A customer or a company files a complaint about itself. The submitter is the
  // session, never a value in the body: a company cannot choose which company it is
  // filing as, and neither kind may name a responsible company or an employee,
  // because the fault decision belongs to the desk and is written only at closure.
  if (pathname === '/api/complaints' && req.method === 'POST') {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) return sendJson(res, 401, { success: false, error: 'AUTH_REQUIRED' });
    const status = String(sessionUser.status || 'active').toLowerCase();
    if (status !== 'active') return sendJson(res, 403, { success: false, error: 'ACCOUNT_NOT_ACTIVE' });
    const kind = sessionUser.role === 'customer' ? 'customer'
      : (['company', 'partner_company'].indexOf(sessionUser.role) !== -1 ? 'company' : null);
    if (!kind) {
      return sendJson(res, 403, { success: false, error: 'COMPLAINT_SUBMITTER_NOT_ALLOWED',
        message: 'تقديم الشكوى متاح لحساب العميل أو حساب الشركة.' });
    }
    if (kind === 'company' && !sessionUser.company_id) {
      return sendJson(res, 400, { success: false, error: 'COMPANY_NOT_LINKED' });
    }
    let b = {};
    try { b = (await parseJsonBody(req)) || {}; } catch (_) { b = {}; }
    const complaints = require('./repos/complaintsRepo');
    try {
      const created = complaints.createComplaint({
        submitterKind: kind,
        submittedByPersonId: kind === 'customer' ? sessionUser.person_id : null,
        submittedByCompanyId: kind === 'company' ? sessionUser.company_id : null,
        recordedByUserId: null,
        onBehalf: false,
        topic: b.topic || 'unspecified',
        category: b.category || null,
        details: b.details || null
      });
      try {
        require('./repos/opsRepo').recordActivity({
          actorUserId: sessionUser.id, entityType: 'complaint', entityId: created.id,
          action: 'complaint_filed', description: created.reference + ' filed by the ' + kind
        });
      } catch (_) {}
      return sendJson(res, 201, { success: true, data: created });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.code || err.message });
    }
  }

  // A sales employee reads back the complaints they personally recorded, and only
  // the reference and the status: no review note, no fault decision, no details, and
  // no row recorded by anyone else. The scope is on the server, so a request cannot
  // ask for someone else's rows by changing a parameter.
  if (pathname === '/api/sales/complaints/my' && req.method === 'GET') {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) return sendJson(res, 401, { success: false, error: 'AUTH_REQUIRED' });
    const isSales = ['sales_employee', 'sales_agent'].indexOf(sessionUser.role) !== -1;
    if (!isSales) return sendJson(res, 403, { success: false, error: 'SALES_ONLY' });
    if (!require('./permissionsRepo').hasGrant(sessionUser.id, 'complaints.record')) {
      return sendJson(res, 200, { success: true, data: [] });
    }
    const rows = require('./repos/complaintsRepo').listRecordedBy(sessionUser.id);
    return sendJson(res, 200, { success: true, data: rows });
  }

  // The submitter reads back only what they filed. Nothing else on the desk is
  // visible from here, and the fault decision appears only once it is written.
  if (pathname === '/api/complaints/my' && req.method === 'GET') {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) return sendJson(res, 401, { success: false, error: 'AUTH_REQUIRED' });
    const complaints = require('./repos/complaintsRepo');
    const isCustomer = sessionUser.role === 'customer';
    const isCompany = ['company', 'partner_company'].indexOf(sessionUser.role) !== -1;
    if (!isCustomer && !isCompany) return sendJson(res, 200, { success: true, data: [] });
    const list = complaints.listComplaints(isCustomer
      ? { submittedByPersonId: sessionUser.person_id }
      : { submittedByCompanyId: sessionUser.company_id });
    return sendJson(res, 200, { success: true, data: list });
  }

  const complaintStatusMatch = pathname.match(/^\/api\/admin\/complaints\/([^/]+)\/status$/);
  if (complaintStatusMatch && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'complaints.review'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    const complaints = require('./repos/complaintsRepo');
    let b = {};
    try { b = (await parseJsonBody(req)) || {}; } catch (_) { b = {}; }
    const id = decodeURIComponent(complaintStatusMatch[1]);
    try {
      const moved = complaints.moveToUnderReview(id, { actorUserId: adminUser.id, note: b.note || null });
      if (!moved) return sendJson(res, 404, { success: false, error: 'COMPLAINT_NOT_FOUND' });
      return sendJson(res, 200, { success: true, data: moved });
    } catch (err) {
      return sendJson(res, 409, { success: false, error: err.code || err.message });
    }
  }

  const complaintFirstResponseMatch = pathname.match(/^\/api\/admin\/complaints\/([^/]+)\/first-response$/);
  if (complaintFirstResponseMatch && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'complaints.review'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    const complaints = require('./repos/complaintsRepo');
    let b = {};
    try { b = (await parseJsonBody(req)) || {}; } catch (_) { b = {}; }
    const id = decodeURIComponent(complaintFirstResponseMatch[1]);
    try {
      const answered = complaints.recordFirstResponse(id, { actorUserId: adminUser.id, note: b.note || null });
      if (!answered) return sendJson(res, 404, { success: false, error: 'COMPLAINT_NOT_FOUND' });
      return sendJson(res, 200, { success: true, data: answered });
    } catch (err) {
      return sendJson(res, 409, { success: false, error: err.code || err.message });
    }
  }

  const complaintCloseMatch = pathname.match(/^\/api\/admin\/complaints\/([^/]+)\/close$/);
  if (complaintCloseMatch && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'complaints.close'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    const complaints = require('./repos/complaintsRepo');
    let b = {};
    try { b = (await parseJsonBody(req)) || {}; } catch (_) { b = {}; }
    const id = decodeURIComponent(complaintCloseMatch[1]);
    const fault = b.company_at_fault === true ? true : (b.company_at_fault === false ? false : null);
    try {
      const closed = complaints.closeComplaint(id, {
        decision: b.decision || null, companyAtFault: fault, actorUserId: adminUser.id, note: b.note || null
      });
      if (!closed) return sendJson(res, 404, { success: false, error: 'COMPLAINT_NOT_FOUND' });
      try {
        require('./repos/opsRepo').recordActivity({
          actorUserId: adminUser.id, entityType: 'complaint', entityId: id,
          action: 'complaint_' + closed.status,
          description: closed.reference + (fault === null ? '; no fault decision' : (fault ? '; company at fault' : '; company not at fault'))
        });
      } catch (_) {}
      return sendJson(res, 200, { success: true, data: closed });
    } catch (err) {
      return sendJson(res, err.code === 'COMPLAINT_ALREADY_CLOSED' ? 409 : 400, { success: false, error: err.code || err.message });
    }
  }

  // The request's own due date, edited by an administrator. It is a stored field:
  // the value written here is what the page reads back and what the overdue
  // display measures against, never creation plus two.
  const requestDueMatch = pathname.match(/^\/api\/admin\/requests\/([^/]+)\/due-date$/);
  if (requestDueMatch && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    const crm = require('./repos/crmRepo');
    const requestId = decodeURIComponent(requestDueMatch[1]);
    let b = {};
    try { b = (await parseJsonBody(req)) || {}; } catch (_) { b = {}; }
    const due = b.due_at || b.dueDate || null;
    if (!due || !/^\d{4}-\d{2}-\d{2}/.test(String(due))) {
      return sendJson(res, 400, { success: false, error: 'DUE_DATE_REQUIRED' });
    }
    const existing = crm.getRequest(requestId);
    if (!existing) return sendJson(res, 404, { success: false, error: 'REQUEST_NOT_FOUND' });
    const updated = crm.updateRequest(existing.id, { dueAt: String(due) }, { actorUserId: adminUser.id, note: 'تعديل مهلة الطلب' });
    try {
      db.recordAuditLog({
        actorUserId: adminUser.id, actorRole: adminUser.role, targetUserId: null,
        action: 'REQUEST_DUE_DATE_CHANGED',
        details: { requestId: existing.id, from: existing.due_at || null, to: String(due) }
      });
    } catch (_) {}
    return sendJson(res, 200, { success: true, data: updated });
  }

  // A new version of a commission rule. The caller gives the effective date and
  // the rate; the version it replaces ends the day before that date, derived
  // here, and a date that lands inside an existing window is refused instead of
  // saved. Nothing recalculates a posted commission.
  const ruleVersionMatch = pathname.match(/^\/api\/admin\/companies\/agreements\/([^/]+)\/commission-rules$/);
  if (ruleVersionMatch && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'commissions.versions'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    const companies = require('./repos/companiesRepo');
    const agreementId = decodeURIComponent(ruleVersionMatch[1]);
    let b = {};
    try { b = (await parseJsonBody(req)) || {}; } catch (_) { b = {}; }
    try {
      const made = companies.addRuleVersion({
        agreementId,
        rateBp: b.rate_bp != null ? Number(b.rate_bp) : null,
        effectiveFrom: b.effective_from || null,
        createdByUserId: adminUser.id
      });
      try {
        require('./repos/opsRepo').recordActivity({
          actorUserId: adminUser.id, entityType: 'agreement', entityId: agreementId,
          action: 'commission_rule_versioned',
          description: 'rate ' + made.rate_bp + ' bp from ' + made.effective_from
        });
      } catch (_) {}
      try {
        db.recordAuditLog({
          actorUserId: adminUser.id, actorRole: adminUser.role, targetUserId: null,
          action: 'AGREEMENT_COMMISSION_RULE_VERSIONED',
          details: { agreementId: agreementId, ruleId: made.id, rateBp: made.rate_bp, effectiveFrom: made.effective_from }
        });
      } catch (_) {}
      return sendJson(res, 201, { success: true, data: made });
    } catch (err) {
      const code = err.code || err.message;
      if (code === 'RULE_WINDOW_OVERLAP') {
        return sendJson(res, 409, {
          success: false, error: 'RULE_WINDOW_OVERLAP',
          message: 'التاريخ يقع داخل نسخة سارية (' + err.from + ' — ' + (err.to || 'مفتوحة') + '). اختر تاريخاً بعد نهايتها.',
          covering_from: err.from, covering_to: err.to || null
        });
      }
      if (code === 'AGREEMENT_NOT_FOUND') return sendJson(res, 404, { success: false, error: code });
      return sendJson(res, 400, { success: false, error: code });
    }
  }

  // A company application's decision was written on the page: the stage changed,
  // an audit line appeared, and on approval a company row was invented from the
  // local list. The application table has the status, the reviewer and the history
  // for it, so the decision is recorded there and nowhere else.
  const applicationDecisionMatch = pathname.match(/^\/api\/admin\/companies\/applications\/([^/]+)\/decision$/);
  if (applicationDecisionMatch && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    // Sabry's rule: only the Super Admin reviews a company application. The
    // tier is checked before the capability, so a regular administrator hears the
    // rule that actually refuses them.
    if (adminUser.role !== 'super_admin') return sendJson(res, 403, { success: false, error: 'SUPER_ADMIN_REQUIRED', message: 'Only the Super Admin approves or rejects a company application.' });
    try { uiVisibilityRepo.requireCapability(adminUser, 'companies.applications.decide'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    const companiesRepo = require('./repos/companiesRepo');
    const applicationId = decodeURIComponent(applicationDecisionMatch[1]);
    let b = {};
    try { b = (await parseJsonBody(req)) || {}; } catch (_) { b = {}; }
    const DECISIONS = {
      approved: 'approved',
      rejected: 'rejected',
      waiting_docs: 'needs_information',
      needs_information: 'needs_information'
    };
    const decision = DECISIONS[String(b.decision || '')] || null;
    if (!decision) return sendJson(res, 400, { success: false, error: 'INVALID_DECISION' });
    const application = companiesRepo.getApplication(applicationId);
    if (!application) return sendJson(res, 404, { success: false, error: 'APPLICATION_NOT_FOUND' });
    if (['approved', 'rejected', 'withdrawn'].indexOf(application.status) !== -1) {
      return sendJson(res, 409, { success: false, error: 'APPLICATION_ALREADY_DECIDED', status: application.status });
    }
    let company = null;
    if (decision === 'approved' && !application.company_id) {
      // A licence that already belongs to a company creates nothing: no duplicate,
      // no link by name. The application is flagged and waits for the Super Admin.
      const licenceMatch = application.license_number ? companiesRepo.getCompanyByLicense(application.license_number) : null;
      if (licenceMatch) {
        const flagged = companiesRepo.flagLicenceConflict(applicationId, {
          matchedCompanyId: licenceMatch.id, actorUserId: adminUser.id, note: b.note || null
        });
        try {
          require('./repos/opsRepo').recordActivity({
            actorUserId: adminUser.id, entityType: 'company_application', entityId: applicationId,
            action: 'application_licence_conflict',
            description: applicationId + ' licence matches company ' + licenceMatch.id + '; nothing created'
          });
        } catch (_) {}
        try {
          db.recordAuditLog({
            actorUserId: adminUser.id, actorRole: adminUser.role, targetUserId: null,
            action: 'COMPANY_APPLICATION_LICENCE_CONFLICT',
            details: { applicationId: applicationId, matchedCompanyId: licenceMatch.id, licence: application.license_number }
          });
        } catch (_) {}
        return sendJson(res, 409, { success: false, error: 'LICENSE_CONFLICT', matched_company_id: licenceMatch.id, data: { application: flagged } });
      }
    }
    let updated = null;
    if (decision === 'approved' && !application.company_id) {
      // Company row, application status, the applicant's role and the company_users
      // link all land in one transaction, so a company never exists with a login
      // that answers 403. The licence was compared above; nothing is linked by name.
      try {
        const approved = db.approveCompanyApplication(applicationId, { actorUserId: adminUser.id, note: b.note || null });
        updated = approved && approved.application;
        company = approved && approved.company;
      } catch (err) {
        return sendJson(res, 400, { success: false, error: err.code || err.message || 'APPROVAL_FAILED' });
      }
    } else {
      updated = companiesRepo.updateApplicationStatus(applicationId, decision, {
        reviewerUserId: adminUser.id, notes: b.note || null
      });
      if (company) companiesRepo.linkApplicationToCompany(applicationId, company.id);
    }
    try {
      require('./repos/opsRepo').recordActivity({
        actorUserId: adminUser.id, entityType: 'company_application', entityId: applicationId,
        action: 'application_' + decision,
        description: 'Application ' + applicationId + ' -> ' + decision + (company ? '; company ' + company.id : '')
      });
    } catch (_) {}
    // The decision belongs in the audit log, not only in the activity feed: the
    // account-approval route writes one, and this route decides whether a company
    // exists at all.
    try {
      db.recordAuditLog({
        actorUserId: adminUser.id, actorRole: adminUser.role, targetUserId: null,
        action: 'COMPANY_APPLICATION_' + String(decision).toUpperCase(),
        details: { applicationId: applicationId, companyId: company ? company.id : null, note: b.note || null }
      });
    } catch (_) {}
    return sendJson(res, 200, { success: true, data: { application: companiesRepo.getApplication(applicationId), company: company } });
  }

  // Creating a company program, approving it, and reserving seats on a trip are
  // three decisions the profits pages used to make in localStorage.
  if (pathname === '/api/admin/programs' && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'programs.create'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    const catalog = require('./repos/catalogRepo');
    let b = {};
    try { b = (await parseJsonBody(req)) || {}; } catch (_) { b = {}; }
    const companyId = b.company_id || b.companyId || null;
    if (!companyId) return sendJson(res, 400, { success: false, error: 'COMPANY_REQUIRED' });
    if (!b.title_ar && !b.titleAr) return sendJson(res, 400, { success: false, error: 'TITLE_REQUIRED' });
    const category = String(b.category || 'umrah');
    if (['umrah', 'hajj'].indexOf(category) === -1) return sendJson(res, 400, { success: false, error: 'INVALID_CATEGORY' });
    try {
      const created = catalog.createProgram({
        companyId,
        category,
        tier: b.tier || 'standard',
        titleAr: b.title_ar || b.titleAr,
        titleEn: b.title_en || b.titleEn || null,
        descriptionAr: b.description_ar || null,
        durationDays: b.duration_days != null ? Number(b.duration_days) : null,
        hotelTier: b.hotel_tier || null,
        transport: b.transport || null,
        status: 'draft'
      });
      try {
        require('./repos/opsRepo').recordActivity({
          actorUserId: adminUser.id, entityType: 'program', entityId: created.id,
          action: 'program_created', description: 'Program created: ' + created.title_ar
        });
      } catch (_) {}
      return sendJson(res, 201, { success: true, data: created });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  const programApproveMatch = pathname.match(/^\/api\/admin\/programs\/([^/]+)\/approve$/);
  if (programApproveMatch && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'programs.approve'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    const catalog = require('./repos/catalogRepo');
    const programId = decodeURIComponent(programApproveMatch[1]);
    const result = catalog.setProgramStatus(programId, 'active', { actorUserId: adminUser.id });
    if (result.error === 'PROGRAM_NOT_FOUND') return sendJson(res, 404, { success: false, error: result.error });
    if (result.error === 'STATUS_UNCHANGED') return sendJson(res, 409, { success: false, error: result.error });
    if (result.error === 'PROGRAM_NOT_AWAITING_APPROVAL') return sendJson(res, 409, { success: false, error: result.error });
    if (result.error) return sendJson(res, 400, { success: false, error: result.error });
    try {
      require('./repos/opsRepo').recordActivity({
        actorUserId: adminUser.id, entityType: 'program', entityId: programId,
        action: 'program_approved', description: 'Program approved: ' + result.program.title_ar
      });
    } catch (_) {}
    return sendJson(res, 200, { success: true, data: result.program });
  }

  const tripReserveMatch = pathname.match(/^\/api\/admin\/trips\/([^/]+)\/reserve$/);
  if (tripReserveMatch && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'trips.reserve'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    const catalog = require('./repos/catalogRepo');
    const tripId = decodeURIComponent(tripReserveMatch[1]);
    let b = {};
    try { b = (await parseJsonBody(req)) || {}; } catch (_) { b = {}; }
    const result = catalog.reserveTripSeats(tripId, b.seats);
    if (result.error === 'TRIP_NOT_FOUND') return sendJson(res, 404, { success: false, error: result.error });
    if (result.error === 'OVERSELLING_PREVENTED') {
      return sendJson(res, 409, { success: false, error: result.error, available: result.available, capacity: result.capacity, reserved: result.reserved });
    }
    if (result.error) return sendJson(res, 400, { success: false, error: result.error });
    try {
      require('./repos/opsRepo').recordActivity({
        actorUserId: adminUser.id, entityType: 'trip', entityId: tripId,
        action: 'trip_seats_reserved',
        description: result.seats_added + ' seats; ' + result.trip.seats_reserved + '/' + result.trip.capacity
      });
    } catch (_) {}
    return sendJson(res, 200, { success: true, data: result.trip, seats_added: result.seats_added });
  }

  if (pathname === '/api/admin/companies/overview' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      return sendJson(res, 200, Object.assign({ success: true }, db.getAdminCompaniesOverview()));
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err.message });
    }
  }

  // The four live cards the admin pages read instead of a prototype list: the
  // money notices that actually arrived, the money slice of the audit trail,
  // the agreement history and the weekly working hours. Read-only, admin only.
  if (pathname === '/api/admin/payments/notices' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      return sendJson(res, 200, Object.assign({ success: true }, db.liveFeed.adminMoneyNotices(searchParams.get('limit'), adminUser.id)));
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err.message });
    }
  }

  if (pathname === '/api/admin/profits/audit' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      return sendJson(res, 200, Object.assign({ success: true }, db.liveFeed.moneyAuditTrail(searchParams.get('limit'))));
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err.message });
    }
  }

  if (pathname === '/api/admin/companies/agreement-history' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      return sendJson(res, 200, Object.assign({ success: true }, db.liveFeed.agreementHistory(searchParams.get('limit'))));
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err.message });
    }
  }

  if (pathname === '/api/admin/profits/approvals' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      return sendJson(res, 200, Object.assign({ success: true }, db.liveFeed.approvalLog(searchParams.get('limit'))));
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err.message });
    }
  }

  if (pathname === '/api/admin/payments/bonuses' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      return sendJson(res, 200, Object.assign({ success: true }, db.liveFeed.shiftBonuses(searchParams.get('limit'))));
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err.message });
    }
  }

  if (pathname === '/api/admin/sales/working-hours' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      return sendJson(res, 200, Object.assign({ success: true }, db.liveFeed.workingHours()));
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err.message });
    }
  }

  if (pathname === '/api/admin/companies' && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'companies.create'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    // The company route creates a login as well, so it carries the same grant.
    if (!db.canCreateAccounts(adminUser)) {
      return sendJson(res, 403, { success: false, error: 'ACCOUNT_CREATION_NOT_GRANTED',
        message: 'إنشاء الحسابات صلاحية تُمنح من مدير النظام الأعلى، ولا تُفترض لأي حساب إداري.' });
    }
    try {
      const b = await parseJsonBody(req);
      const created = db.createCompanyAccount({
        accountStatus: adminUser.role === 'super_admin' ? 'active' : 'pending_review',
        nameAr: b.name_ar || b.nameAr,
        nameEn: b.name_en || b.nameEn || null,
        licenseNumber: b.license_number || b.licenseNumber || null,
        commercialRegistry: b.commercial_registry || b.cr_number || b.commercialRegistry || null,
        responsiblePerson: b.responsible_person || b.responsiblePerson || null,
        phone: b.phone,
        email: b.email || null,
        whatsapp: b.whatsapp || null,
        governorate: b.governorate || b.city || null,
        address: b.address || b.hq_address || null,
        depositPercent: b.deposit_percent != null ? b.deposit_percent : 30,
        commissionBp: b.rate_bp != null ? b.rate_bp
          : (b.commission_percent != null ? Math.round(Number(b.commission_percent) * 100)
          : (b.miqat_share != null ? Math.round(Number(b.miqat_share) * 100) : null)),
        password: b.password || b.init_pass,
        accountName: b.account_name || b.accountName || null,
        adminUser
      });
      return sendJson(res, 201, {
        success: true,
        company: created.company,
        agreement: created.agreement,
        commission_rate_bp: created.rule ? created.rule.rate_bp : null,
        commission_rate_percent: created.rule ? created.rule.rate_bp / 100 : null,
        user: buildSafeUserPayload(created.user)
      });
    } catch (err) {
      const notFound = ['COMPANY_NAME_REQUIRED', 'INVALID_PHONE', 'PHONE_EXISTS', 'EMAIL_EXISTS', 'LICENSE_EXISTS',
                        'INVALID_COMMISSION_RATE', 'INVALID_DEPOSIT_PERCENT'].includes(err.message);
      return sendJson(res, notFound ? 400 : 400, { success: false, error: err.message });
    }
  }

  const admCompCommissionMatch = pathname.match(/^\/api\/admin\/companies\/([^/]+)\/commission$/);
  if (admCompCommissionMatch && req.method === 'PATCH') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const body = await parseJsonBody(req);
      const pct = body.rate_percent != null ? body.rate_percent
        : (body.commission_percent != null ? body.commission_percent : null);
      const rateBp = body.rate_bp != null ? Number(body.rate_bp) : Math.round(Number(pct) * 100);
      const company = db.setCompanyCommissionRate(decodeURIComponent(admCompCommissionMatch[1]), rateBp, adminUser);
      return sendJson(res, 200, { success: true, company });
    } catch (err) {
      const status = (err.message === 'COMPANY_NOT_FOUND' || err.message === 'AGREEMENT_NOT_FOUND') ? 404 : 400;
      return sendJson(res, status, { success: false, error: err.message });
    }
  }

  const admCompReviewMatch = pathname.match(/^\/api\/admin\/companies\/([^/]+)\/review$/);
  if (admCompReviewMatch && req.method === 'PATCH') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const body = await parseJsonBody(req);
      const company = db.adminReviewCompanyApplication(decodeURIComponent(admCompReviewMatch[1]), body.decision, body.notes || '', adminUser);
      return sendJson(res, 200, { success: true, company: buildSafeUserPayload(company) });
    } catch (err) {
      return sendJson(res, err.message === 'COMPANY_NOT_FOUND' ? 404 : 400, { success: false, error: err.message });
    }
  }

  // The two backup cards on the payments backup page. They read and write
  // backup_runs through the same repository the accounts portal uses, so a
  // backup taken from either place is the same row and the same file.
  if (pathname === '/api/admin/reconciliation/cases' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      return sendJson(res, 200, { success: true, cases: db.getReconciliationCases({ status: searchParams.get('status') || null }) });
    } catch (err) { return sendJson(res, 500, { success: false, error: 'RECONCILIATION_READ_FAILED', message: err.message }); }
  }

  const reconStatus = pathname.match(/^\/api\/admin\/reconciliation\/cases\/([^/]+)\/status$/);
  if (reconStatus && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const body = await parseJsonBody(req);
      const out = db.setReconciliationStatus({
        id: decodeURIComponent(reconStatus[1]),
        status: String(body.status || ''),
        actorUserId: adminUser.id,
        note: body.note ? String(body.note).slice(0, 500) : null
      });
      if (out.error === 'CASE_NOT_FOUND') return sendJson(res, 404, { success: false, error: 'CASE_NOT_FOUND' });
      if (out.error === 'INVALID_STATUS') return sendJson(res, 400, { success: false, error: 'INVALID_STATUS' });
      // The ladder is the owner's rule: open moves to investigating, investigating
      // moves to resolved or written off, and those two are terminal. The refusal
      // names both ends and the moves that were available.
      if (out.error === 'TRANSITION_NOT_ALLOWED') {
        return sendJson(res, 409, {
          success: false, error: 'TRANSITION_NOT_ALLOWED',
          from: out.from, to: out.to, allowed: out.allowed,
          message: 'A reconciliation case moves open -> investigating, and investigating -> resolved or written off. Both of those are terminal.'
        });
      }
      return sendJson(res, 200, { success: true, changed: out.changed });
    } catch (err) { return sendJson(res, 400, { success: false, error: 'RECONCILIATION_STATUS_FAILED', message: err.message }); }
  }

  // The path a case took, read from the audit rows every status change already
  // writes. Read-only, and only this case's own rows.
  const reconHistory = pathname.match(/^\/api\/admin\/reconciliation\/cases\/([^/]+)\/history$/);
  if (reconHistory && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const id = decodeURIComponent(reconHistory[1]);
      // db is the module here, not the handle: the raw statements go through db.db.
      const rows = db.db.prepare(`
        SELECT a.id, a.action, a.before_json, a.after_json, a.reason, a.created_at, u.name AS actor_name
          FROM audit_log a
          LEFT JOIN users u ON u.id = a.actor_user_id
         WHERE a.entity_type = 'reconciliation_case' AND a.entity_id = ?
         ORDER BY a.created_at ASC
      `).all(id);
      return sendJson(res, 200, { success: true, history: rows });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: 'RECONCILIATION_HISTORY_FAILED', message: err.message });
    }
  }

  if (pathname === '/api/admin/create-account/pending' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { return sendJson(res, 200, { success: true, ...db.getCreateAccountPending() }); }
    catch (err) { return sendJson(res, 500, { success: false, error: 'PENDING_COUNTS_FAILED', message: err.message }); }
  }

  if (pathname === '/api/admin/backups' && (req.method === 'GET' || req.method === 'POST')) {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const reportsRepo = require('./reportsRepo');
      if (req.method === 'GET') {
        return sendJson(res, 200, {
          success: true,
          data: reportsRepo.listBackups({ kind: searchParams.get('kind') || 'all' }),
          storage: reportsRepo.storagePanel()
        });
      }
      const body = await parseJsonBody(req);
      return sendJson(res, 201, { success: true, data: reportsRepo.runBackup(adminUser, body || {}) });
    } catch (err) { return sendJson(res, err.status || 500, { success: false, error: err.code || 'BACKUP_FAILED', message: err.message }); }
  }

  const adminBackupRestore = pathname.match(/^\/api\/admin\/backups\/([^/]+)\/restore$/);
  if (adminBackupRestore && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const reportsRepo = require('./reportsRepo');
      return sendJson(res, 201, { success: true, data: reportsRepo.runRestore(adminUser, decodeURIComponent(adminBackupRestore[1])) });
    } catch (err) { return sendJson(res, err.status || 500, { success: false, error: err.code || 'RESTORE_FAILED', message: err.message }); }
  }

  if (pathname === '/api/admin/audit-center' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const limit = parseInt(searchParams.get('limit') || '100', 10);
      const action = searchParams.get('action') || null;
      const out = db.getAuditCenterLogs({ limit, action });
      return sendJson(res, 200, { success: true, rows: out.rows, total: out.total });
    } catch (err) { return sendJson(res, 500, { success: false, error: 'AUDIT_CENTER_FAILED', message: err.message }); }
  }

  // The reassignment engine, run on demand by an administrator. The same sweep
  // also runs on its own timer; this route exists so a person can see what it
  // would do, and so the rule can be checked without waiting.
  if (pathname === '/api/admin/requests/reassign-sweep' && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const engine = require('./repos/reassignmentEngine');
      const body = await parseJsonBody(req).catch(() => ({}));
      const result = engine.sweep(body && body.hours !== undefined ? { hours: Number(body.hours) } : {});
      return sendJson(res, 200, { success: true, result });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: 'REASSIGN_SWEEP_FAILED', message: err.message });
    }
  }

  // The employee panel: the administrator's file on one employee, admin only,
  // inside the review window the settings hold.
  if (pathname === '/api/admin/sales/employees' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const panelRepo = require('./repos/employeePanelRepo');
      return sendJson(res, 200, { success: true, window: panelRepo.windowDays(), employees: panelRepo.employeeList() });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: 'EMPLOYEE_LIST_FAILED' });
    }
  }

  // The commission ledger the admin reads. The ladder itself is evidence-driven
  // (commissionRepo.refreshAccrual), so this route only reads it: there is no
  // hand-move of a commission stage here, by design.
  if (pathname === '/api/admin/sales/commissions' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const commissions = require('./repos/commissionRepo');
      const status = searchParams.get('status');
      const rows = commissions.listAccrualsForAdmin({ status, limit: searchParams.get('limit') });
      return sendJson(res, 200, { success: true, count: rows.length, accruals: rows });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: 'COMMISSION_LEDGER_FAILED' });
    }
  }

  // A sales employee's monthly target is a number on their own row, so changing it
  // is a write with an audit row carrying the previous value, not a page edit.
  const salesTargetMatch = pathname.match(/^\/api\/admin\/sales\/employees\/([^/]+)\/target$/);
  if (salesTargetMatch && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'sales.targets'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    const panelRepo = require('./repos/employeePanelRepo');
    try {
      const body = await parseJsonBody(req);
      const out = panelRepo.setMonthlyTarget({
        employeeId: decodeURIComponent(salesTargetMatch[1]),
        target: body && body.target,
        actorUserId: adminUser.id,
        reason: body && typeof body.reason === 'string' ? body.reason.slice(0, 300) : null
      });
      if (out.error === 'EMPLOYEE_NOT_FOUND') return sendJson(res, 404, { success: false, error: out.error });
      if (out.error === 'INVALID_TARGET') return sendJson(res, 400, { success: false, error: out.error });
      return sendJson(res, 200, { success: true, data: out });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: 'TARGET_UPDATE_FAILED' });
    }
  }

  if (pathname.startsWith('/api/admin/sales/employees/') && pathname.endsWith('/panel') && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    const employeeId = pathname.slice('/api/admin/sales/employees/'.length, -'/panel'.length);
    try {
      const panelRepo = require('./repos/employeePanelRepo');
      const data = panelRepo.panel(decodeURIComponent(employeeId));
      if (!data) return sendJson(res, 404, { success: false, error: 'EMPLOYEE_NOT_FOUND' });
      return sendJson(res, 200, { success: true, data });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: 'EMPLOYEE_PANEL_FAILED', message: err.message });
    }
  }

  // One customer moves to another sales employee. The sweep that moves overdue
  // requests is a different job and is not reused for a single move.
  const salesReassignMatch = pathname.match(/^\/api\/admin\/sales\/customers\/([^/]+)\/reassign$/);
  if (salesReassignMatch && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try { uiVisibilityRepo.requireCapability(adminUser, 'sales.reassign'); }
    catch (err) { return sendJson(res, err.status || 403, { success: false, error: err.code || 'CAPABILITY_HIDDEN', message: err.message }); }
    try {
      const body = await parseJsonBody(req);
      const result = db.salesRepo.reassignCustomer({
        customerId: decodeURIComponent(salesReassignMatch[1]),
        toEmployeeId: body.to_employee_id || body.toEmployeeId,
        reason: body.reason || '',
        adminUser
      });
      return sendJson(res, 200, { success: true, customer: result.customer, from: result.from, to: result.to });
    } catch (err) {
      const code = err.message || 'REASSIGN_FAILED';
      const status = code === 'CUSTOMER_NOT_FOUND' || code === 'EMPLOYEE_NOT_FOUND' ? 404 : 400;
      return sendJson(res, status, { success: false, error: code });
    }
  }

  if (pathname === '/api/admin/requests/assignment-pool' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const engine = require('./repos/reassignmentEngine');
      return sendJson(res, 200, {
        success: true,
        settings: engine.settings(),
        pool: engine.candidatePool(),
        next: engine.pickNextHolder()
      });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: 'ASSIGNMENT_POOL_FAILED' });
    }
  }

  if (pathname === '/api/admin/audit-logs' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    const limit = parseInt(searchParams.get('limit') || '50', 10);
    const action = searchParams.get('action') || null;
    return sendJson(res, 200, { success: true, data: db.getAccountAuditLogs({ limit, action }) });
  }

  // The issues card on the system-health page reads these rows. Every issue
  // names the row it came from; when no row fails, the list is empty and the
  // page says so instead of showing a sample problem.
  function healthIssuesFrom(sql) {
    const issues = [];
    const push = (severity, id, title_ar, title_en, detail_ar, detail_en) => issues.push({ severity, id, title_ar, title_en, detail_ar, detail_en });
    try {
      const failedBackups = sql.prepare("SELECT reference, failure_reason, finished_at FROM backup_runs WHERE status = 'failed' ORDER BY COALESCE(finished_at, created_at) DESC LIMIT 3").all();
      for (const b of failedBackups) {
        push('high', b.reference, 'نسخة احتياطية فاشلة', 'Failed backup',
          'النسخة ' + b.reference + ' فشلت: ' + (b.failure_reason || 'من غير سبب مسجل') + '.',
          'Backup ' + b.reference + ' failed: ' + (b.failure_reason || 'no reason recorded') + '.');
      }
      const failedReports = sql.prepare("SELECT reference, failure_reason FROM report_runs WHERE status = 'failed' ORDER BY created_at DESC LIMIT 3").all();
      for (const r of failedReports) {
        push('medium', r.reference, 'تقرير فاشل', 'Failed report',
          'التقرير ' + r.reference + ' فشل: ' + (r.failure_reason || 'من غير سبب مسجل') + '.',
          'Report ' + r.reference + ' failed: ' + (r.failure_reason || 'no reason recorded') + '.');
      }
      const refused = sql.prepare("SELECT COUNT(*) AS c FROM activity_events WHERE action = 'capability_refused' AND created_at >= datetime('now', '-1 day')").get();
      if (refused && refused.c > 0) {
        push('medium', 'capability_refused', 'أفعال مرفوضة آخر ٢٤ ساعة', 'Refused actions in the last 24 hours',
          refused.c + ' محاولة اترفضت بسبب صلاحية مخفية.',
          refused.c + ' attempt(s) were refused because a capability is hidden.');
      }
    } catch (err) {
      push('low', 'health_read_failed', 'قراءة التشخيص فشلت', 'Health read failed',
        'تعذر قراءة سجلات النسخ والتقارير: ' + err.message,
        'Could not read the backup and report logs: ' + err.message);
    }
    return issues;
  }

  // ---- IP blocks: recorded decisions, and what they are worth on this deployment ----
  // Every route here needs the same permission, and every action writes an audit row.
  // The answer always carries the enforcement status, because a block row on a build
  // whose client address cannot be vouched for is a decision that is not being enforced,
  // and the screen has to be able to say so instead of implying a working block.
  if (pathname === '/api/admin/security/ip-blocks/status' && req.method === 'GET') {
    const adminUser = requireIpBlockActor(req, res);
    if (!adminUser) return;
    return sendJson(res, 200, { success: true, data: { enforcement: clientAddress.status() } });
  }

  if (pathname === '/api/admin/security/ip-blocks' && req.method === 'GET') {
    const adminUser = requireIpBlockActor(req, res);
    if (!adminUser) return;
    try {
      const blocks = ipBlocksRepo.listBlocks({
        limit: searchParams.get('limit') || null,
        includeLifted: searchParams.get('includeLifted') !== 'false'
      });
      return sendJson(res, 200, { success: true, count: blocks.length, data: blocks, enforcement: clientAddress.status() });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err.code || 'IP_BLOCKS_UNREADABLE', message: err.message });
    }
  }

  if (pathname === '/api/admin/security/ip-blocks' && req.method === 'POST') {
    const adminUser = requireIpBlockActor(req, res);
    if (!adminUser) return;
    try {
      const body = await parseJsonBody(req);
      const created = ipBlocksRepo.createBlock(adminUser, body || {});
      return sendJson(res, 201, { success: true, data: created.block, enforcement: created.enforcement });
    } catch (err) {
      return sendJson(res, err.status || 400, { success: false, error: err.code || 'IP_BLOCK_FAILED', message: err.message });
    }
  }

  const ipLiftMatch = pathname.match(/^\/api\/admin\/security\/ip-blocks\/([^/]+)\/lift$/);
  if (ipLiftMatch && req.method === 'POST') {
    const adminUser = requireIpBlockActor(req, res);
    if (!adminUser) return;
    try {
      const body = await parseJsonBody(req);
      const lifted = ipBlocksRepo.liftBlock(adminUser, decodeURIComponent(ipLiftMatch[1]), body || {});
      return sendJson(res, 200, { success: true, data: lifted.block, enforcement: lifted.enforcement });
    } catch (err) {
      return sendJson(res, err.status || 400, { success: false, error: err.code || 'IP_LIFT_FAILED', message: err.message });
    }
  }

  if (pathname === '/api/admin/control-center' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const data = db.getAdminControlCenter();
      const quickCheck = db.db.prepare('PRAGMA quick_check(1)').get();
      let dbSizeKb = 0;
      try { dbSizeKb = Math.round(fs.statSync(path.resolve(__dirname, '..', 'data', 'miqat.db')).size / 1024); } catch (_) {}

      return sendJson(res, 200, Object.assign({ success: true }, data, {
        systemHealth: {
          uptime_seconds: Math.round(process.uptime()),
          memory_mb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
          db_size_kb: dbSizeKb,
          db_integrity: (quickCheck && quickCheck.quick_check) || 'ok'
        },
        counts: {
          users: db.db.prepare('SELECT COUNT(*) AS c FROM users').get().c,
          active_sessions: db.db.prepare("SELECT COUNT(*) AS c FROM sessions WHERE expires_at > strftime('%Y-%m-%dT%H:%M:%fZ','now')").get().c,
          companies: db.db.prepare('SELECT COUNT(*) AS c FROM companies').get().c,
          requests: db.db.prepare('SELECT COUNT(*) AS c FROM requests').get().c,
          bookings: db.db.prepare('SELECT COUNT(*) AS c FROM bookings').get().c,
          documents: db.db.prepare('SELECT COUNT(*) AS c FROM documents').get().c
        },
        healthIssues: healthIssuesFrom(db.db),
        sourceMeta: { checkedAt: new Date().toISOString() }
      }));
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err.message });
    }
  }

  // The control center's cards read this: one request, every list the page
  // shows, each one a query over the tables it belongs to. A list that carries
  // seeded demo rows says so, so the page can label it honestly.
  if (pathname === '/api/admin/control-center/board' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const sql = db.db;
      const hoursSince = (iso) => {
        const t = Date.parse(iso || '');
        if (!t) return null;
        return Math.max(0, Math.round((Date.now() - t) / 3600000));
      };
      const waitLabel = (iso) => {
        const h = hoursSince(iso);
        if (h === null) return { ar: 'من غير وقت مسجل', en: 'No time recorded' };
        if (h < 1) return { ar: 'أقل من ساعة', en: 'Under an hour' };
        return { ar: 'منذ ' + h + ' ساعة', en: h + 'h ago' };
      };

      // Demo is a fact about the row, carried by its own flag.
      const isSeededRow = (table, id) => {
        if (!table || !id) return false;
        try {
          const row = sql.prepare('SELECT is_demo FROM ' + table + ' WHERE id = ?').get(id);
          return !!(row && Number(row.is_demo) === 1);
        } catch (_) { return false; }
      };
      const actionItems = [];
      const pushItem = (o) => {
        const w = waitLabel(o.created_at);
        actionItems.push(Object.assign({ wait_label_ar: w.ar, wait_label_en: w.en, status: 'pending', seeded: isSeededRow(o.__table, o.id) }, o));
      };

      // A licence review is its own line in the queue, not folded into the ordinary
      // pending decision: it waits on the Super Admin and must not disappear the way
      // a row missing from a count does.
      for (const a of sql.prepare("SELECT id, company_id, proposed_name_ar, proposed_name_en, submitted_at, status FROM company_applications WHERE status IN (" + OPEN_APPLICATION_STATUSES.map((x) => "'" + x + "'").join(',') + ") ORDER BY submitted_at DESC LIMIT 10").all()) {
        const licenceReview = a.status === 'license_review';
        pushItem({ __table: 'company_applications', id: 'app:' + a.id, category: 'company_application', severity: 'high', title_ar: 'طلب انضمام شركة: ' + (a.proposed_name_ar || a.id), title_en: 'Company application: ' + (a.proposed_name_en || a.proposed_name_ar || a.id), reason_ar: licenceReview ? 'مراجعة ترخيص: الترخيص مطابق لشركة قائمة، بانتظار قرار مدير النظام الأعلى' : 'طلب بانتظار قرار الإدارة', reason_en: licenceReview ? 'Licence review: the licence matches an existing company; waiting on the Super Admin' : 'Waiting on an admin decision', impact_ar: 'فتح حساب شركة جديد', impact_en: 'Opens a new company account', owner_ar: 'المالك / الإدارة', owner_en: 'Owner / Admin', entity_type: 'company', entity_id: a.company_id || a.id, created_at: a.submitted_at });
      }
      // The refunds table allows requested, approved, rejected and paid. A
      // refund waiting on a decision is 'requested'; 'pending' never matched a
      // row, so the queue was never watching refunds at all.
      for (const r of sql.prepare("SELECT id, reference, amount_piastres, created_at FROM refunds WHERE status = 'requested' ORDER BY created_at ASC LIMIT 10").all()) {
        pushItem({ __table: 'refunds', id: 'refund:' + r.id, category: 'approval', severity: 'high', title_ar: 'طلب استرداد ' + r.reference, title_en: 'Refund request ' + r.reference, reason_ar: 'مبلغ ' + (r.amount_piastres / 100).toFixed(2) + ' ج.م مستني قرار', reason_en: (r.amount_piastres / 100).toFixed(2) + ' EGP waiting on a decision', impact_ar: 'فلوس العميل', impact_en: 'Customer money', owner_ar: 'الحسابات', owner_en: 'Accounts', entity_type: 'refund', entity_id: r.id, created_at: r.created_at });
      }
      for (const r of sql.prepare("SELECT id, reference, permission_label_ar, permission_label_en, created_at FROM permission_requests WHERE status IN ('open','pending') ORDER BY created_at ASC LIMIT 10").all()) {
        pushItem({ __table: 'permission_requests', id: 'perm:' + r.id, category: 'approval', severity: 'medium', title_ar: 'طلب صلاحية: ' + (r.permission_label_ar || r.reference), title_en: 'Permission request: ' + (r.permission_label_en || r.reference), reason_ar: 'بانتظار قرار', reason_en: 'Waiting on a decision', impact_ar: 'صلاحيات موظف', impact_en: 'Employee permissions', owner_ar: 'الإدارة', owner_en: 'Admin', entity_type: 'request', entity_id: r.id, created_at: r.created_at });
      }
      // Same defect as the refunds query: a cancellation awaiting a decision is
      // 'requested', not 'pending'.
      for (const r of sql.prepare("SELECT id, booking_id, reason, created_at FROM booking_cancellations WHERE status = 'requested' ORDER BY created_at ASC LIMIT 10").all()) {
        pushItem({ __table: 'booking_cancellations', id: 'cancel:' + r.id, category: 'approval', severity: 'high', title_ar: 'طلب إلغاء حجز ' + r.booking_id, title_en: 'Cancellation request for booking ' + r.booking_id, reason_ar: r.reason || 'من غير سبب مسجل', reason_en: r.reason || 'No reason recorded', impact_ar: 'حجز وفلوس', impact_en: 'A booking and its money', owner_ar: 'الحسابات', owner_en: 'Accounts', entity_type: 'request', entity_id: r.id, created_at: r.created_at });
      }
      for (const r of sql.prepare("SELECT r.id, r.reference, s.due_at FROM request_sla s JOIN requests r ON r.id = s.request_id WHERE s.status IN ('running','paused') AND s.due_at < strftime('%Y-%m-%dT%H:%M:%fZ','now') ORDER BY s.due_at ASC LIMIT 10").all()) {
        pushItem({ __table: 'requests', id: 'sla:' + r.id, category: 'overdue_request', severity: 'critical', title_ar: 'تجاوز مهلة الرد: ' + r.reference, title_en: 'Response SLA breached: ' + r.reference, reason_ar: 'المهلة خلصت والطلب لسه مفتوح', reason_en: 'The deadline passed with the request still open', impact_ar: 'عميل مستني', impact_en: 'A customer is waiting', owner_ar: 'متابعة الطلبات', owner_en: 'Request desk', entity_type: 'request', entity_id: r.id, created_at: r.due_at });
      }
      for (const r of sql.prepare("SELECT id, kind, created_at FROM reconciliation_cases WHERE status IN ('open','pending') ORDER BY created_at ASC LIMIT 10").all()) {
        pushItem({ __table: 'reconciliation_cases', id: 'recon:' + r.id, category: 'approval', severity: 'medium', title_ar: 'حالة تسوية مفتوحة ' + r.id, title_en: 'Open reconciliation case ' + r.id, reason_ar: 'محتاجة قرار', reason_en: 'Needs a decision', impact_ar: 'مطابقة مالية', impact_en: 'Financial matching', owner_ar: 'الحسابات', owner_en: 'Accounts', entity_type: 'request', entity_id: r.id, created_at: r.created_at });
      }

      const activity = sql.prepare("SELECT a.id, a.action, a.entity_type, a.entity_id, a.actor_role, a.created_at, u.name AS actor_name FROM audit_log a LEFT JOIN users u ON u.id = a.actor_user_id ORDER BY a.created_at DESC LIMIT 25").all()
        .map((a) => ({ id: a.id, actor_ar: a.actor_name || a.actor_role || 'النظام', actor_en: a.actor_name || a.actor_role || 'System', dept_ar: a.actor_role || '', dept_en: a.actor_role || '', action_ar: a.action, action_en: a.action, severity: 'low', status: 'success', source_ar: a.entity_type || '', source_en: a.entity_type || '', timestamp: a.created_at, entity_type: a.entity_type, entity_id: a.entity_id }));

      const stageMap = (s) => {
        if (s === 'fresh_lead') return 'new';
        if (s === 'booked_pending_contract' || s === 'booked_pending_payment' || s === 'booked') return 'booked';
        return s || 'new';
      };
      const custRows = sql.prepare("SELECT c.id, c.name_ar, c.name_en, c.governorate, c.stage, c.company_name_ar, c.company_name_en, c.owner_employee_id, c.booking_completed, c.contract_signed, c.payment_confirmed, c.is_demo, c.created_at, c.updated_at, p.title_ar AS program_ar, p.title_en AS program_en FROM sales_customers c LEFT JOIN programs p ON p.id = c.program_id ORDER BY c.updated_at DESC LIMIT 200").all();
      const customers = custRows.map((c) => ({ id: c.id, name_ar: c.name_ar, name_en: c.name_en || c.name_ar, stage: stageMap(c.stage), stage_raw: c.stage, gov: c.governorate || '', company_ar: c.company_name_ar || '', company_en: c.company_name_en || c.company_name_ar || '', employee_id: c.owner_employee_id, payment_incomplete: !c.payment_confirmed && !!c.booking_completed, program_ar: c.program_ar || '', program_en: c.program_en || c.program_ar || '', created_at: c.created_at, updated_at: c.updated_at, is_demo: !!c.is_demo }));

      const companies = sql.prepare(`SELECT c.id, c.name_ar, c.name_en, c.status, c.governorate,
          (SELECT COUNT(*) FROM programs p WHERE p.company_id = c.id) AS programs_count,
          (SELECT COUNT(*) FROM bookings b WHERE b.company_id = c.id) AS bookings,
          (SELECT COUNT(*) FROM contracts ct JOIN bookings b2 ON b2.id = ct.booking_id WHERE b2.company_id = c.id AND ct.status = 'signed') AS completed_contracts
        FROM companies c ORDER BY c.created_at DESC`).all()
        .map((c) => ({ id: c.id, name_ar: c.name_ar, name_en: c.name_en || c.name_ar, status: c.status === 'pending_review' ? 'pending_application' : (c.status || 'active'), programs_count: c.programs_count, bookings: c.bookings, completed_contracts: c.completed_contracts, conversion_pct: c.bookings ? Math.round((c.completed_contracts / c.bookings) * 1000) / 10 : 0, response_sla_min: null, city_ar: c.governorate || '', city_en: c.governorate || '' }));

      const employeeRequests = sql.prepare(`SELECT r.id, r.employee_id, r.kind, r.title_ar, r.title_en, r.status, r.created_at,
          (SELECT COUNT(*) FROM employee_requests x WHERE x.id = r.id) AS n
        FROM employee_requests r ORDER BY r.created_at DESC LIMIT 50`).all()
        .map((r) => ({ id: r.id, employee_id: r.employee_id, customer_id: null, company_id: null, subject_ar: r.title_ar, subject_en: r.title_en || r.title_ar, status: r.status === 'pending' ? 'unanswered' : r.status, wait_hours: hoursSince(r.created_at), created_at: r.created_at }));

      // The trend series are counted from created_at on the three tables the
      // charts name. No forecast: nothing in the schema produces one, so the
      // series carries the actual counts only.
      const seriesFor = (days, bucket) => {
        const start = new Date(Date.now() - days * 86400000);
        const iso = start.toISOString();
        const buckets = [];
        const keyOf = (dateIso) => {
          const d = new Date(dateIso);
          if (bucket === 'month') return d.toISOString().slice(0, 7);
          if (bucket === 'week') { const t = new Date(d); t.setUTCDate(t.getUTCDate() - t.getUTCDay()); return t.toISOString().slice(0, 10); }
          return d.toISOString().slice(0, 10);
        };
        const span = bucket === 'month' ? 5 : (bucket === 'week' ? 5 : 7);
        for (let i = span - 1; i >= 0; i--) {
          const d = new Date(Date.now());
          if (bucket === 'month') { d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - i); }
          else if (bucket === 'week') { d.setUTCDate(d.getUTCDate() - d.getUTCDay() - i * 7); }
          else { d.setUTCDate(d.getUTCDate() - i); }
          buckets.push({ key: bucket === 'month' ? d.toISOString().slice(0, 7) : d.toISOString().slice(0, 10), label: d.toISOString().slice(0, 10), customers: 0, bookings: 0, contracts: 0 });
        }
        const countInto = (table, field) => {
          let rows = [];
          try { rows = sql.prepare('SELECT ' + field + ' AS ts FROM ' + table + ' WHERE ' + field + ' >= ?').all(iso); } catch (_) { return; }
          for (const r of rows) {
            const k = keyOf(r.ts);
            const b = buckets.find((x) => x.key === k);
            if (b) b[table === 'sales_customers' ? 'customers' : (table === 'bookings' ? 'bookings' : 'contracts')] += 1;
          }
        };
        countInto('sales_customers', 'created_at');
        countInto('bookings', 'created_at');
        countInto('contracts', 'created_at');
        return {
          labels_ar: buckets.map((b) => b.label),
          labels_en: buckets.map((b) => b.label),
          customers: buckets.map((b) => b.customers),
          bookings: buckets.map((b) => b.bookings),
          contracts: buckets.map((b) => b.contracts),
          forecast_customers: buckets.map(() => null)
        };
      };

      const govRows = sql.prepare("SELECT COALESCE(governorate,'') AS gov, COUNT(*) AS c FROM sales_customers GROUP BY COALESCE(governorate,'') ORDER BY c DESC").all();
      const govTotal = govRows.reduce((n, g) => n + g.c, 0);

      const backup = sql.prepare("SELECT reference, status, size_bytes, finished_at, started_at FROM backup_runs ORDER BY COALESCE(finished_at, created_at) DESC LIMIT 1").get() || null;

      const counts = {
        users: sql.prepare('SELECT COUNT(*) AS c FROM users').get().c,
        active_sessions: sql.prepare("SELECT COUNT(*) AS c FROM sessions WHERE expires_at > strftime('%Y-%m-%dT%H:%M:%fZ','now')").get().c,
        companies: sql.prepare('SELECT COUNT(*) AS c FROM companies').get().c,
        requests: sql.prepare('SELECT COUNT(*) AS c FROM requests').get().c,
        bookings: sql.prepare('SELECT COUNT(*) AS c FROM bookings').get().c,
        documents: sql.prepare('SELECT COUNT(*) AS c FROM documents').get().c,
        customers: custRows.length,
        contracts: sql.prepare('SELECT COUNT(*) AS c FROM contracts').get().c
      };

      return sendJson(res, 200, {
        success: true,
        generated_at: new Date().toISOString(),
        counts,
        actionItems,
        activity,
        customers,
        companies,
        employeeRequests,
        governorates: govRows.map((g) => ({ gov: g.gov, customers: g.c, share_pct: govTotal ? Math.round((g.c / govTotal) * 1000) / 10 : 0 })),
        series: { daily: seriesFor(7, 'day'), weekly: seriesFor(35, 'week'), monthly: seriesFor(150, 'month') },
        health: { uptime_seconds: Math.round(process.uptime()), memory_mb: Math.round(process.memoryUsage().rss / (1024 * 1024)), issues: healthIssuesFrom(sql) },
        backup: backup ? { reference: backup.reference, status: backup.status, size_bytes: backup.size_bytes, at: backup.finished_at || backup.started_at } : null,
        demo_rows: {
          customers: custRows.filter((c) => c.is_demo).length,
          customers_total: custRows.length
        },
        // How many rows behind each card were planted by the install itself:
        // the is_demo flag where the table has one, and the recorded seed moment
        // everywhere else, so a card can say what its numbers really are.
        seeded: (function () {
          const counts = (table) => {
            try {
              const total = sql.prepare('SELECT COUNT(*) AS c FROM ' + table).get().c;
              const seeded = sql.prepare('SELECT COUNT(*) AS c FROM ' + table + ' WHERE is_demo = 1').get().c;
              return { seeded, total };
            } catch (_) { return { seeded: 0, total: 0 }; }
          };
          return {
            customers: { seeded: custRows.filter((c) => c.is_demo).length, total: custRows.length },
            companies: counts('companies'),
            programs: counts('programs'),
            bookings: counts('bookings'),
            contracts: counts('contracts'),
            requests: counts('requests'),
            employeeRequests: counts('employee_requests')
          };
        })()
      });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err.message });
    }
  }

  // ==================== STATIC FILE SERVING ====================
  // Nine admin pages are the Super Admin's alone. A hidden link is not a
  // permission, so the refusal happens here, on the file itself: a regular
  // administrator who types the URL gets the same answer as one who never saw it.
  // admin-system-health.html is a tenth admin page the navigation links without a
  // label. It is guarded, and that is a decision, not a default: Sabry settled
  // that system health stays Super Admin only, so it is on this list by his rule.
  const SUPER_ADMIN_ONLY_PAGES = [
    '/admin-control-center.html',
    '/admin-accounts-dashboard.html',
    '/admin-sales-dashboard.html',
    '/admin-companies-dashboard.html',
    '/admin-users-dashboard.html',
    '/admin-profits-dashboard.html',
    '/admin-transactions.html',
    '/admin-create-account.html',
    '/admin-daily-requests.html',
    '/admin-system-health.html'
  ];
  {
    const asked = decodeURIComponent(pathname);
    if (SUPER_ADMIN_ONLY_PAGES.indexOf(asked) !== -1) {
      const viewer = getSessionUser(req);
      if (!viewer || viewer.role !== 'super_admin') {
        res.writeHead(403, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end('<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>وصول مقيد</title></head><body style="font-family:system-ui;padding:3rem;text-align:center;">' +
          '<h1 style="font-size:1.4rem;">وصول مقيد</h1>' +
          '<p>هذه الصفحة لمدير النظام الأعلى وحده. سجّل الدخول بحساب مدير النظام الأعلى للوصول إليها.</p>' +
          '<p style="color:#666;font-size:0.9rem;" dir="ltr">Restricted: this page is for the Super Admin tier only.</p>' +
          '</body></html>');
        return;
      }
    }
  }

  let reqPath = decodeURIComponent(pathname);
  if (reqPath === '/' || reqPath === '') {
    reqPath = '/index.html';
  }

  let filePath = path.join(ROOT_DIR, reqPath);

  // Security: prevent path traversal
  if (!filePath.startsWith(ROOT_DIR)) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    res.end('Forbidden');
    return;
  }

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found: ' + reqPath);
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const mime = MIME_TYPES[ext] || 'application/octet-stream';

    res.writeHead(200, {
      'Content-Type': mime,
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': (ext === '.html' || ext === '.css') ? 'no-cache, no-store, must-revalidate' : 'public, max-age=3600'
    });

    fs.createReadStream(filePath).pipe(res);
  });
}

/**
 * One request must never end the process for everybody.
 *
 * handleRequest is async, and a route that throws inside it used to reject the
 * promise the server never looked at: Node answers an unhandled rejection by
 * exiting, so a single bad request took the whole server down. The wrapper below
 * answers 500 and keeps serving, and a rejected promise that escapes some other
 * path is logged rather than fatal.
 */
const server = http.createServer((req, res) => {
  Promise.resolve()
    .then(() => handleRequest(req, res))
    .catch((err) => {
      const line = (err && err.stack ? String(err.stack).split('\n')[0] : String(err));
      console.error('[http] request failed: ' + line);
      try {
        if (!res.headersSent) {
          res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ success: false, error: 'INTERNAL_ERROR' }));
        } else {
          res.end();
        }
      } catch (_) {}
    });
});

process.on('unhandledRejection', (reason) => {
  console.error('[process] unhandled rejection: ' + (reason && reason.stack ? String(reason.stack).split('\n')[0] : String(reason)));
});

// The reassignment sweep runs unattended. It is in-process on purpose: this
// build has no job runner, and inventing one for a single rule would be more
// machinery than the rule needs. MIQAT_REASSIGN_SWEEP=off stops it (the suite
// runs with it off, so a test never races the clock).
let reassignTimer = null;
function startReassignmentSweep() {
  if (String(process.env.MIQAT_REASSIGN_SWEEP || '').toLowerCase() === 'off') return;
  const engine = require('./repos/reassignmentEngine');
  const cfg = engine.settings();
  if (!cfg.enabled) return;
  const everyMs = Math.max(60, cfg.sweep_minutes) * 60 * 1000;
  const tick = () => {
    try {
      const out = engine.sweep();
      if (out && out.moved && out.moved.length) {
        console.log('[reassign] moved ' + out.moved.length + ' request(s)');
      }
    } catch (err) {
      console.log('[reassign] sweep failed: ' + err.message);
    }
  };
  setTimeout(tick, 60000).unref();
  reassignTimer = setInterval(tick, everyMs);
  reassignTimer.unref();
}
startReassignmentSweep();

server.listen(PORT, '127.0.0.1', () => {
  console.log(`=======================================================`);
  console.log(`  MIQAT JOURNEYHUB PLATFORM SERVER IS RUNNING          `);
  console.log(`  Local URL: http://127.0.0.1:${PORT}/                 `);
  console.log(`  Programs API: http://127.0.0.1:${PORT}/api/programs `);
  console.log(`  Requests API: http://127.0.0.1:${PORT}/api/requests `);
  // No number in the log. If none is configured, say that rather than print one.
  console.log(whatsapp.WHATSAPP_RECEIVER_PHONE_LOCAL
    ? '  WhatsApp receiver: configured from MIQAT_WHATSAPP_RECEIVER'
    : '  WhatsApp receiver: not configured (set MIQAT_WHATSAPP_RECEIVER to enable)');
  console.log(`=======================================================`);
});
