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
const whatsapp = require('./whatsapp');
const mockPaymentService = require('./mockPaymentService');
const companyMockData = require('./companyMockData');

// --- Rate Limiting Store (In-memory sliding window) ---
const rateLimitBuckets = new Map();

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

const PORT = process.env.PORT || 4173;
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
  if (user.role === 'admin') {
    return { valid: true, target: 'admin-control-center.html' };
  }

  // Unknown role
  return { valid: false, target: null, error: 'UNAUTHORIZED_ROLE' };
}

/**
 * Main HTTP Handler
 */
const server = http.createServer(async (req, res) => {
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
  const pathname = urlObj.pathname;
  const searchParams = urlObj.searchParams;

  // ==================== REST APIS ====================

  // 1. GET /api/health
  if (pathname === '/api/health' && req.method === 'GET') {
    return sendJson(res, 200, {
      status: 'ok',
      service: 'Miqat JourneyHub Platform API',
      timestamp: new Date().toISOString(),
      whatsappReceiver: whatsapp.WHATSAPP_RECEIVER_PHONE_LOCAL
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

    const period = searchParams.get('period') || 'all';
    const specificDate = searchParams.get('date') || null;
    const metrics = companyMockData.getDashboardMetrics(period, specificDate);

    // Merge authoritative session user details
    metrics.company = {
      ...metrics.company,
      id: sessionUser.id,
      name: sessionUser.name,
      responsible_person: sessionUser.responsible_person || 'محمد سعيد',
      phone: sessionUser.phone,
      email: sessionUser.email,
      governorate: sessionUser.governorate || 'الجيزة',
      license_number: sessionUser.license_number || '47852',
      status: sessionUser.status || 'active'
    };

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

    const bookings = companyMockData.getBookings({ search, program, dateFrom, dateTo, bookingStatus, paymentStatus });

    return sendJson(res, 200, {
      success: true,
      totalCount: companyMockData.RAW_BOOKINGS.length,
      filteredCount: bookings.length,
      data: bookings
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

    const finData = companyMockData.getFinancialOverviewData({
      period,
      search,
      program,
      source,
      method,
      verification
    });

    finData.company = {
      ...finData.company,
      id: sessionUser.id,
      name: sessionUser.name,
      responsible_person: sessionUser.responsible_person || 'محمد سعيد',
      phone: sessionUser.phone,
      email: sessionUser.email,
      governorate: sessionUser.governorate || 'الجيزة',
      license_number: sessionUser.license_number || '47852',
      status: sessionUser.status || 'active'
    };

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
    const booking = companyMockData.getBookingById(bookingId);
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
    const result = companyMockData.confirmBooking(bookingId, sessionUser);
    if (!result.success) return sendJson(res, 400, result);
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
    const result = companyMockData.reportPayment(bookingId, body, sessionUser);
    if (!result.success) return sendJson(res, 400, result);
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
    const result = companyMockData.rejectBooking(bookingId, body, sessionUser);
    if (!result.success) return sendJson(res, 400, result);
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
    const result = companyMockData.requestProgramChange(bookingId, body, sessionUser);
    if (!result.success) return sendJson(res, 400, result);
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

    const programs = companyMockData.getCompanyPrograms(filters);
    const summary = companyMockData.getCompanyProgramsSummary();

    return sendJson(res, 200, {
      success: true,
      data: programs,
      summary,
      totalCount: programs.length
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
    const program = companyMockData.getCompanyProgramById(programId);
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
    const result = companyMockData.createCompanyProgram(body, sessionUser);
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
    const result = companyMockData.updateCompanyProgram(programId, body, sessionUser);
    if (!result.success) return sendJson(res, 400, result);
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
    const result = companyMockData.archiveOrDeleteCompanyProgram(programId, sessionUser);
    if (!result.success) return sendJson(res, 400, result);
    return sendJson(res, 200, result);
  }

  // 7p. POST /api/company/upload (Image Upload with Persistence)
  if (pathname === '/api/company/upload' && req.method === 'POST') {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) return sendJson(res, 401, { success: false, error: 'Authentication required' });
    if (sessionUser.role !== 'company' && sessionUser.role !== 'partner_company') {
      return sendJson(res, 403, { success: false, error: 'Partner company authorization required' });
    }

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

      const safeBaseName = (filename || 'program-img').replace(/[^a-zA-Z0-9_-]/g, '_');
      const uniqueName = `upload_${Date.now()}_${safeBaseName}${ext}`;
      const uploadDir = path.join(ROOT_DIR, 'assets', 'uploads');
      if (!fs.existsSync(uploadDir)) {
        fs.mkdirSync(uploadDir, { recursive: true });
      }

      const filePath = path.join(uploadDir, uniqueName);
      fs.writeFileSync(filePath, buffer);

      return sendJson(res, 200, {
        success: true,
        url: `./assets/uploads/${uniqueName}`,
        filename: uniqueName,
        size: buffer.length
      });
    } catch (err) {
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

    const filters = { period, dateFrom, dateTo, type, status, bookingRef, search };
    let notifications = db.getCompanyNotificationsFromDb(sessionUser.company_id || 'comp_aldorra_01', filters);
    if (!notifications || notifications.length === 0) {
      notifications = companyMockData.getCompanyNotifications(filters);
    }
    const summary = db.getCompanyNotificationsSummaryFromDb(sessionUser.company_id || 'comp_aldorra_01');

    return sendJson(res, 200, {
      success: true,
      totalCount: summary.total,
      filteredCount: notifications.length,
      data: notifications
    });
  }

  // 7r. GET /api/company/notifications/summary (Partner Company Notifications Summary KPI)
  if (pathname === '/api/company/notifications/summary' && req.method === 'GET') {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) return sendJson(res, 401, { success: false, error: 'Authentication required' });
    if (sessionUser.role !== 'company' && sessionUser.role !== 'partner_company') {
      return sendJson(res, 403, { success: false, error: 'Partner company authorization required' });
    }

    let summary = db.getCompanyNotificationsSummaryFromDb(sessionUser.company_id || 'comp_aldorra_01');
    if (!summary || summary.total === 0) {
      summary = companyMockData.getCompanyNotificationsSummary();
    }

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

    db.markCompanyNotificationReadInDb(notifId, isUnread);
    const updated = companyMockData.markCompanyNotificationRead(notifId, isUnread);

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

    db.markAllCompanyNotificationsReadInDb(sessionUser.company_id || 'comp_aldorra_01');
    companyMockData.markAllCompanyNotificationsRead();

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
          working_hours_ar: 'يومياً من ٩:٠٠ ص حتى ٦:٠٠ م (بتوقيت القاهرة)',
          working_hours_en: 'Daily 9:00 AM - 6:00 PM (Cairo Time)'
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
        documents: [
          {
            id: 'commercial_registry',
            name_ar: 'السجل التجاري الساري',
            name_en: 'Valid Commercial Register',
            file_name: 'CR_Registration_2026.pdf',
            status: 'uploaded',
            status_ar: 'تم الرفع',
            status_en: 'Uploaded',
            size_ar: '٢٫٤ ميجابايت',
            size_en: '2.4 MB'
          },
          {
            id: 'tourism_license',
            name_ar: 'ترخيص وزارة السياحة المصرية (فئة أ)',
            name_en: 'Egyptian Ministry of Tourism License (Cat A)',
            file_name: 'Tourism_License_CatA.pdf',
            status: 'under_review',
            status_ar: 'قيد الفحص والتدقيق',
            status_en: 'Under Verification',
            size_ar: '٣٫١ ميجابايت',
            size_en: '3.1 MB'
          },
          {
            id: 'tax_card',
            name_ar: 'البطاقة الضريبية الرسمية سارية',
            name_en: 'Valid Corporate Tax Card',
            file_name: 'Tax_Card_Scan.pdf',
            status: 'uploaded',
            status_ar: 'تم الرفع',
            status_en: 'Uploaded',
            size_ar: '١٫٨ ميجابايت',
            size_en: '1.8 MB'
          },
          {
            id: 'bank_certificate',
            name_ar: 'شهادة حساب بنكي رسمي باسم الشركة',
            name_en: 'Official Corporate Bank Account Certificate',
            file_name: 'Corporate_Bank_IBAN.pdf',
            status: 'under_review',
            status_ar: 'قيد الفحص والتدقيق',
            status_en: 'Under Verification',
            size_ar: '١٫٢ ميجابايت',
            size_en: '1.2 MB'
          }
        ]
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
        notes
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

    const staffRoles = new Set(['admin', 'sales_employee', 'sales_agent', 'accounts_employee', 'accountant']);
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
      if (!['admin', 'sales_employee', 'sales_agent'].includes(sessionUser.role)) {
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
      const preview = mockPaymentService.previewPayment({ programId, travelersCount, paymentOption });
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
    if (sessionUser.role !== 'admin') {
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
      if (sessionUser.role !== 'admin') {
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
    if (sessionUser.role !== 'admin' && payment.customer_id !== sessionUser.id) {
      return sendJson(res, 403, { success: false, error: 'Access denied' });
    }

    return sendJson(res, 200, { success: true, payment });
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
      return sendJson(res, 400, { success: false, error: err.message });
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

  if (pathname === '/api/sales/work-session/break/start' && req.method === 'POST') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    const result = db.salesRepo.startBreak(ctx.employee.id);
    if (!result.ok) return sendJson(res, 400, { success: false, error: result.error });
    return sendJson(res, 200, { success: true, workSession: result.session });
  }

  if (pathname === '/api/sales/work-session/break/end' && req.method === 'POST') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    const result = db.salesRepo.endBreak(ctx.employee.id);
    if (!result.ok) return sendJson(res, 400, { success: false, error: result.error });
    return sendJson(res, 200, { success: true, workSession: result.session });
  }

  if (pathname === '/api/sales/calls' && req.method === 'POST') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    try {
      const body = await parseJsonBody(req);
      const call = db.salesRepo.recordCall(ctx.employee.id, body);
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
    return sendJson(res, 200, { success: true, items: db.salesRepo.getCompanySyncHistory(companyId) });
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
    db.salesRepo.markNotificationRead(ctx.employee.id, decodeURIComponent(salesNotifReadMatch[1]));
    return sendJson(res, 200, { success: true });
  }

  const salesNotifDelMatch = pathname.match(/^\/api\/sales\/notifications\/([^/]+)$/);
  if (salesNotifDelMatch && req.method === 'DELETE') {
    const ctx = requireSalesContext(req, res);
    if (!ctx) return;
    db.salesRepo.deleteNotification(ctx.employee.id, decodeURIComponent(salesNotifDelMatch[1]));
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
    if (!['accounts_employee', 'accountant', 'admin'].includes(user.role) || (user.status || 'active') !== 'active') {
      sendJson(res, 403, { success: false, error: 'FORBIDDEN_ROLE' });
      return null;
    }
    return user;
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
      const payment = db.verifyPaymentRecord(decodeURIComponent(accPayVerifyMatch[1]), user, body || {});
      return sendJson(res, 200, { success: true, payment });
    } catch (err) {
      return sendJson(res, err.message === 'PAYMENT_NOT_FOUND' ? 404 : 400, { success: false, error: err.message });
    }
  }

  if (pathname === '/api/accounts/profile' && req.method === 'GET') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    const token = extractSessionToken(req);
    return sendJson(res, 200, { success: true, ...db.getAccountsProfileData(user, token) });
  }

  if (pathname === '/api/accounts/profile/contact' && req.method === 'PATCH') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    try {
      const body = await parseJsonBody(req);
      const data = db.updateAccountsContact(user.id, body || {});
      return sendJson(res, 200, { success: true, ...data });
    } catch (err) {
      return sendJson(res, err.message === 'PHONE_EXISTS' ? 409 : 400, { success: false, error: err.message });
    }
  }

  if (pathname === '/api/accounts/profile/sessions/terminate-others' && req.method === 'POST') {
    const user = requireAccountsContext(req, res);
    if (!user) return;
    const token = extractSessionToken(req);
    return sendJson(res, 200, { success: true, ...db.terminateOtherUserSessions(user.id, token) });
  }

  // ==================== ADMIN CONTROL CENTER & GOVERNANCE APIS (PROTECTED) ====================
  function requireAdminContext(req, res) {
    const user = getSessionUser(req);
    if (!user) {
      sendJson(res, 401, { success: false, error: 'AUTH_REQUIRED', message: 'Authentication required' });
      return null;
    }
    if (user.role !== 'admin' || (user.status || 'active') !== 'active') {
      sendJson(res, 403, { success: false, error: 'ADMIN_FORBIDDEN', message: 'Active administrator role required' });
      return null;
    }
    return user;
  }

  if (pathname === '/api/admin/users' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    return sendJson(res, 200, { success: true, ...db.getAdminUsersOverview() });
  }

  if (pathname === '/api/admin/users' && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const body = await parseJsonBody(req);
      const user = db.adminCreateUser(body || {}, adminUser);
      return sendJson(res, 201, { success: true, user: buildSafeUserPayload(user) });
    } catch (err) {
      const code = (err.message === 'PHONE_EXISTS' || err.message === 'EMAIL_EXISTS') ? 409 : 400;
      return sendJson(res, code, { success: false, error: err.message });
    }
  }

  const admUserStatusMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/status$/);
  if (admUserStatusMatch && req.method === 'PATCH') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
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
    try {
      const body = await parseJsonBody(req);
      const user = db.adminUpdateUserRole(decodeURIComponent(admUserRoleMatch[1]), body.role, body.reason || '', adminUser);
      return sendJson(res, 200, { success: true, user: buildSafeUserPayload(user) });
    } catch (err) {
      return sendJson(res, err.message === 'USER_NOT_FOUND' ? 404 : 400, { success: false, error: err.message });
    }
  }

  const admUserResetPwMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/reset-password$/);
  if (admUserResetPwMatch && req.method === 'POST') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const body = await parseJsonBody(req);
      db.adminResetUserPassword(decodeURIComponent(admUserResetPwMatch[1]), body.newPassword, adminUser);
      return sendJson(res, 200, { success: true });
    } catch (err) {
      return sendJson(res, err.message === 'USER_NOT_FOUND' ? 404 : 400, { success: false, error: err.message });
    }
  }

  if (pathname === '/api/admin/companies' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    const companies = db.db.prepare(`
      SELECT id, name, phone, email, governorate, company_name, company_name_en, responsible_person,
             license_number, partnership_level, contract_status, status, application_status,
             application_submitted_at, application_notes, created_at
      FROM users WHERE role IN ('company', 'partner_company', 'new_company')
      ORDER BY created_at DESC
    `).all();
    return sendJson(res, 200, { success: true, count: companies.length, data: companies });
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

  if (pathname === '/api/admin/audit-logs' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    const limit = parseInt(searchParams.get('limit') || '50', 10);
    const action = searchParams.get('action') || null;
    return sendJson(res, 200, { success: true, data: db.getAccountAuditLogs({ limit, action }) });
  }

  if (pathname === '/api/admin/control-center' && req.method === 'GET') {
    const adminUser = requireAdminContext(req, res);
    if (!adminUser) return;
    try {
      const sdb = db.db;
      const companyRows = sdb.prepare(`
        SELECT id, name, company_name, company_name_en, governorate, status, contract_status, application_status, partnership_level, created_at
        FROM users WHERE role IN ('company', 'partner_company', 'new_company')
      `).all();
      const programRows = sdb.prepare(`SELECT id, category, title_ar, title_en FROM programs`).all();
      const requestRows = sdb.prepare(`SELECT id, customer_name, customer_governorate, program_id, program_name, status, assigned_employee, created_at, updated_at FROM requests ORDER BY created_at DESC`).all();
      const salesEmpRows = sdb.prepare(`SELECT id, user_id, employee_code, name_ar, name_en, status, daily_target FROM sales_employees`).all();
      const accEmpRows = sdb.prepare(`SELECT id, user_id, employee_code, name_ar, name_en, status FROM accounts_employees`).all();
      const salesCustRows = sdb.prepare(`SELECT id, owner_employee_id, name_ar, name_en, governorate, stage, program_id, booking_completed, contract_signed, payment_confirmed, updated_at FROM sales_customers ORDER BY updated_at DESC`).all();
      const paymentStats = sdb.prepare(`SELECT COUNT(*) AS totalCount, COALESCE(SUM(CASE WHEN status = 'Paid' THEN total_amount ELSE 0 END), 0) AS paidTotal FROM payments`).get();
      const quickCheck = sdb.prepare('PRAGMA quick_check(1)').get();
      let dbSizeKb = 0;
      try { dbSizeKb = Math.round(fs.statSync(path.resolve(__dirname, '..', 'data', 'miqat.db')).size / 1024); } catch (_) {}

      const liveCompanies = companyRows.map(c => {
        const compReqCount = requestRows.filter(r => r.program_name && c.company_name && r.program_name.includes(c.company_name)).length;
        return {
          id: c.id,
          name_ar: c.company_name || c.name,
          name_en: c.company_name_en || c.company_name || c.name,
          governorate: c.governorate || 'cairo',
          status: (c.application_status === 'pending_review' || c.contract_status === 'pending') ? 'pending_application' : (c.status || 'active'),
          active_programs: programRows.length,
          requests_count: compReqCount
        };
      });

      const liveSales = salesEmpRows.map(emp => {
        const empCalls = sdb.prepare(`SELECT COUNT(*) AS n FROM sales_calls WHERE employee_id = ?`).get(emp.id).n;
        const empFollowups = sdb.prepare(`SELECT COUNT(*) AS n FROM sales_followups WHERE employee_id = ?`).get(emp.id).n;
        const empCusts = salesCustRows.filter(c => c.owner_employee_id === emp.id).length;
        const openSess = sdb.prepare(`SELECT id FROM sales_work_sessions WHERE employee_id = ? AND ended_at IS NULL LIMIT 1`).get(emp.id);
        return {
          id: emp.id,
          name_ar: emp.name_ar,
          name_en: emp.name_en || emp.name_ar,
          presence: openSess ? 'online' : (emp.status === 'active' ? 'online' : 'offline'),
          calls: empCalls,
          followups: empFollowups,
          customers: empCusts,
          adherence: Math.min(100, 82 + Math.min(18, empCalls + empFollowups))
        };
      });

      return sendJson(res, 200, {
        success: true,
        companies: liveCompanies,
        salesEmployees: liveSales,
        accountsEmployees: accEmpRows,
        customers: salesCustRows,
        requests: requestRows,
        paymentsSummary: paymentStats,
        auditLogs: db.getAccountAuditLogs({ limit: 15 }),
        systemHealth: {
          uptime_seconds: Math.round(process.uptime()),
          memory_mb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
          db_size_kb: dbSizeKb,
          db_integrity: (quickCheck && quickCheck.quick_check) || 'ok'
        },
        sourceMeta: { checkedAt: new Date().toISOString() }
      });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err.message });
    }
  }

  // ==================== STATIC FILE SERVING ====================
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
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`=======================================================`);
  console.log(`  MIQAT JOURNEYHUB PLATFORM SERVER IS RUNNING          `);
  console.log(`  Local URL: http://127.0.0.1:${PORT}/                 `);
  console.log(`  Programs API: http://127.0.0.1:${PORT}/api/programs `);
  console.log(`  Requests API: http://127.0.0.1:${PORT}/api/requests `);
  console.log(`  WhatsApp Receiver: +${whatsapp.WHATSAPP_RECEIVER_PHONE_INTL} (${whatsapp.WHATSAPP_RECEIVER_PHONE_LOCAL})`);
  console.log(`=======================================================`);
});
