/**
 * Hiding parts of the interface, per person.
 *
 * The rule this store serves: everything is visible to a user by default, an
 * administrator can hide a whole page or one element inside a page, hiding an
 * element leaves the rest of the page visible, and anything hidden shows nothing
 * at all - not a locked or disabled placeholder.
 *
 * This file is the store and the read only. It does not render anything and it
 * does not touch any existing route's data access: the pages ask
 * `GET /api/ui/visibility` what to leave out, and that is the whole contract.
 *
 * `kind` is 'page' (target is a page route such as '/admin-daily-requests.html')
 * or 'element' (target is the element's own selector, e.g. '#perm-source' or
 * '[data-perm-approve]', with page_route naming the page it lives on).
 */
const { db, newId, nowIso } = require('./database');
const { ROUTE_PAGES } = require('./pageDataRoutes');

let opsRepo = null;
try { opsRepo = require('./repos/opsRepo'); } catch (err) { opsRepo = null; }

function recordActivity(args) {
  if (!opsRepo || typeof opsRepo.recordActivity !== 'function') return null;
  try { return opsRepo.recordActivity(args); } catch (err) { return null; }
}

function normalizeRoute(value) {
  const s = String(value || '').trim();
  if (!s) return null;
  return s.startsWith('/') ? s : '/' + s;
}

/** What one person must leave out. Only rows still hidden are returned. */
function visibilityFor(userId) {
  const rows = db.prepare(
    `SELECT kind, target, page_route, reason, capability, capability_scope, hidden_at
       FROM hidden_ui_items
      WHERE user_id = ? AND shown_at IS NULL
      ORDER BY kind, target`
  ).all(userId);
  return {
    pages: rows.filter((r) => r.kind === 'page').map((r) => ({ route: r.target, reason: r.reason || null })),
    elements: rows.filter((r) => r.kind === 'element').map((r) => ({
      page_route: r.page_route, target: r.target, reason: r.reason || null,
      capability: r.capability || null, capability_scope: r.capability_scope || null
    })),
    counts: {
      pages: rows.filter((r) => r.kind === 'page').length,
      elements: rows.filter((r) => r.kind === 'element').length
    }
  };
}

/** The administration's board: who has what hidden, and what was shown again. */
function visibilityBoard(filters = {}) {
  const userId = String(filters.user_id || '').trim();
  const where = userId ? 'WHERE h.user_id = ?' : '';
  const rows = db.prepare(
    `SELECT h.*, u.name AS user_name, u.phone AS user_phone, COALESCE(r.title_ar, r.title_en) AS role_title,
            hb.name AS hidden_by_name, sb.name AS shown_by_name
       FROM hidden_ui_items h
       LEFT JOIN users u ON u.id = h.user_id
       LEFT JOIN roles r ON r.id = u.role
       LEFT JOIN users hb ON hb.id = h.hidden_by_user_id
       LEFT JOIN users sb ON sb.id = h.shown_by_user_id
       ${where}
      ORDER BY (h.shown_at IS NULL) DESC, h.hidden_at DESC
      LIMIT 500`
  ).all(...(userId ? [userId] : []));
  return {
    rows: rows.map((r) => ({
      id: r.id,
      user_id: r.user_id,
      user_name: r.user_name || null,
      user_phone: r.user_phone || null,
      user_role: r.role_title || null,
      kind: r.kind,
      target: r.target,
      page_route: r.page_route || null,
      reason: r.reason || null,
      capability: r.capability || null,
      capability_scope: r.capability_scope || null,
      hidden_by_name: r.hidden_by_name || null,
      hidden_at: r.hidden_at ? String(r.hidden_at).replace('T', ' ').slice(0, 16) : null,
      shown_by_name: r.shown_by_name || null,
      shown_at: r.shown_at ? String(r.shown_at).replace('T', ' ').slice(0, 16) : null,
      active: !r.shown_at
    })),
    active_count: rows.filter((r) => !r.shown_at).length,
    shown_count: rows.filter((r) => r.shown_at).length
  };
}

function validateTarget(kind, target, pageRoute) {
  const t = String(target || '').trim();
  if (!t) throw badRequest('TARGET_REQUIRED', 'Say what is hidden: a page route or an element selector.');
  if (kind === 'page') {
    const route = normalizeRoute(t);
    if (!/^\/[A-Za-z0-9._\-/?=&%]*$/.test(route)) {
      throw badRequest('TARGET_NOT_A_ROUTE', 'A hidden page is named by its route, such as /admin-daily-requests.html.');
    }
    return { target: route, page_route: null };
  }
  if (kind === 'element') {
    // An action with no button on any screen (payroll has no page) is named by the
    // route it lives on; anything else is named by its selector.
    const isRoute = /^\/api\/[A-Za-z0-9_\-/:.]*$/.test(t);
    if (!isRoute && (!/^[#.[]/.test(t) || /[<>;]/.test(t))) {
      throw badRequest('TARGET_NOT_A_SELECTOR', 'A hidden element is named by its selector, such as #perm-source or [data-perm-approve].');
    }
    if (isRoute) return { target: t, page_route: null };
    const route = normalizeRoute(pageRoute);
    if (!route) throw badRequest('PAGE_ROUTE_REQUIRED', 'Say which page the element lives on.');
    return { target: t, page_route: route };
  }
  throw badRequest('KIND_REQUIRED', "kind is 'page' or 'element'.");
}

function badRequest(code, message) {
  const err = new Error(message);
  err.code = code;
  err.status = 400;
  return err;
}

/**
 * Hiding one thing for one person. Hiding something already hidden updates the
 * reason instead of writing a second row, so the board never shows duplicates.
 */
function hideForUser(admin, body = {}) {
  const userId = String(body.user_id || '').trim();
  if (!userId) throw badRequest('USER_REQUIRED', 'Say which user this applies to.');
  const user = db.prepare('SELECT id, name FROM users WHERE id = ?').get(userId);
  if (!user) {
    const err = new Error('No such user.');
    err.code = 'USER_NOT_FOUND';
    err.status = 404;
    throw err;
  }
  const kind = String(body.kind || '').trim();
  const { target, page_route } = validateTarget(kind, body.target, body.page_route);
  const reason = String(body.reason || '').trim().slice(0, 500) || null;
  const existing = db.prepare(
    `SELECT * FROM hidden_ui_items
      WHERE user_id = ? AND kind = ? AND target = ? AND COALESCE(page_route,'') = COALESCE(?,'') AND shown_at IS NULL`
  ).get(userId, kind, target, page_route);
  if (existing) {
    db.prepare('UPDATE hidden_ui_items SET reason = ?, capability = COALESCE(?, capability), capability_scope = COALESCE(?, capability_scope), hidden_by_user_id = ?, hidden_at = ? WHERE id = ?')
      .run(reason, body.capability ? String(body.capability).trim() : null, body.capability_scope ? String(body.capability_scope).trim() : null, admin.id, nowIso(), existing.id);
    return { id: existing.id, created: false, ...visibilityFor(userId) };
  }
  const capability = body.capability ? String(body.capability).trim() : null;
  if (capability && !isKnownCapability(capability)) {
    throw badRequest('CAPABILITY_UNKNOWN', 'That is not a capability the server checks: ' + capability);
  }
  const scope = capability ? (String(body.capability_scope || '').trim() || null) : null;
  const id = newId('hvi');
  db.prepare(
    `INSERT INTO hidden_ui_items (id, user_id, kind, target, page_route, reason, capability, capability_scope, hidden_by_user_id, hidden_at)
     VALUES (?,?,?,?,?,?,?,?,?,?)`
  ).run(id, userId, kind, target, page_route, reason, capability, scope, admin.id, nowIso());
  recordActivity({
    actorUserId: admin.id, entityType: 'hidden_ui_item', entityId: id,
    action: 'ui_item_hidden',
    description: (kind === 'page' ? 'Page hidden: ' : 'Element hidden: ') + target + ' for ' + user.name
  });
  return { id, created: true, ...visibilityFor(userId) };
}

/** Showing it again. The row stays as history; only the active flag clears. */
function showForUser(admin, body = {}) {
  const userId = String(body.user_id || '').trim();
  const kind = String(body.kind || '').trim();
  const target = String(body.target || '').trim();
  const pageRoute = kind === 'element' ? normalizeRoute(body.page_route) : null;
  if (!userId || !kind || !target) throw badRequest('TARGET_REQUIRED', 'user_id, kind and target are required.');
  const row = db.prepare(
    `SELECT * FROM hidden_ui_items
      WHERE user_id = ? AND kind = ? AND target = ? AND COALESCE(page_route,'') = COALESCE(?,'') AND shown_at IS NULL`
  ).get(userId, kind, target, pageRoute);
  if (!row) {
    const err = new Error('That is not hidden for this user.');
    err.code = 'NOT_HIDDEN';
    err.status = 404;
    throw err;
  }
  db.prepare('UPDATE hidden_ui_items SET shown_by_user_id = ?, shown_at = ? WHERE id = ?')
    .run(admin.id, nowIso(), row.id);
  recordActivity({
    actorUserId: admin.id, entityType: 'hidden_ui_item', entityId: row.id,
    action: 'ui_item_shown', description: 'Shown again: ' + target
  });
  return { id: row.id, ...visibilityFor(userId) };
}

/**
 * The API routes that must refuse this person because a page they are not allowed
 * to see is the only page those routes serve.
 *
 * The rule: a route is denied when every page that depends on it is hidden for
 * this person. A route another visible page also needs is left alone, so hiding
 * one page never breaks a page the employee still has. The visibility read itself
 * and the admin surface are never denied - without the read no page could know
 * what to leave out, and the admin console is not the employee's page.
 */
const NEVER_DENIED = [/^\/api\/ui\/visibility$/, /^\/api\/auth\//, /^\/api\/health$/, /^\/api\/admin\//];

function deniedRoutesFor(userId) {
  const hidden = new Set(
    db.prepare("SELECT target FROM hidden_ui_items WHERE user_id = ? AND kind = 'page' AND shown_at IS NULL")
      .all(userId).map((r) => r.target)
  );
  if (!hidden.size) return [];
  const denied = [];
  Object.keys(ROUTE_PAGES).forEach((route) => {
    if (NEVER_DENIED.some((re) => re.test(route))) return;
    const pages = ROUTE_PAGES[route];
    if (pages.length && pages.every((p) => hidden.has(p))) denied.push(route);
  });
  return denied;
}

/** True when this request path is one of the denied routes for this person. */
function isDenied(userId, pathname) {
  return deniedRoutesFor(userId).some((route) => pathname === route || pathname.indexOf(route + '/') === 0);
}

/* ------------------------------------------------------------------ capabilities */

/**
 * The capabilities a hidden target can deny.
 *
 * A capability is what the server checks before doing the work, so one hidden
 * row both takes the control off the screen and refuses the action on the route.
 * Only keys listed here can be attached to a hidden target: a typo would
 * otherwise deny nothing while looking like it denied something.
 */
const CAPABILITIES = {
  'accounts.profile.read': 'Read the employee\'s own profile',
  'accounts.profile.write': 'Change the employee\'s own contact details and settings',
  'accounts.profile.sessions': 'End the employee\'s other sessions',
  'permissions.queue.read': 'Read the permission requests queue',
  'permissions.request.read': 'Read one permission request',
  'permissions.decide': 'Approve or reject a permission request',
  'permissions.revoke': 'Revoke a granted permission',
  'settlements.prepare': 'Prepare, submit, return or annotate a settlement for the administration',
  'settlements.approve': 'Approve or return a company settlement',
  'settlements.execute': 'Execute a company settlement',
  'settlements.confirm': 'Record the company confirming it received a settlement',
  'refunds.decide': 'Approve or reject a refund',
  'expenses.approve': 'Approve or reject an operating expense',
  'refunds.transfer': 'Send, retry or flag a refund transfer',
  'bookings.complete': 'Mark a booking complete',
  'sales.permission_requests.create': 'File a permission request from the sales workspace',
  'payroll.run': 'Run a payroll cycle',
  'payroll.approve': 'Approve a payroll cycle',
  'reconciliation.writeoff': 'Write off a reconciliation case',
  'reconciliation.create': 'Open a reconciliation case from the accounts centre',
  'security.ipblock': 'Block or lift an IP address',
  'users.create': 'Create an account',
  'users.status': 'Change an account\'s status',
  'users.role': 'Change an account\'s role',
  'users.reset_password': 'Reset an account\'s password',
  'payments.verify': 'Confirm or reject a reported payment',
  'payments.correct': 'Record a linked correction against a payment',
  'disputes.resolve': 'Resolve a financial dispute',
  'instalments.mark_overdue': 'Move past-due instalments to the overdue state',
  'contracts.cancel': 'Cancel a contract',
  'sales.customers.cancel': 'Cancel a customer from the sales workspace',
  'documents.approve': 'Approve a document a company uploaded',
  'agreements.approve': 'Approve a company agreement',
  'accounts.approve': 'Approve or reject a new account',
  'sessions.revoke': 'End a live session',
  'requests.assign': 'Assign a request to an employee',
  'shifts.bonus': 'Record a shift bonus',
  'contracts.sign': 'Sign a contract on the company side',
  'contracts.send': 'Send a contract to the customer',
  'contracts.versions': 'Upload a new contract version',
  'shifts.exceptions.revoke': 'Revoke a shift exception',
  'instalments.alert': 'Raise an alert on an instalment',
  'followups.complete': 'Close a follow-up',
  'change_requests.complete': 'Complete a trip or program change request as executed or rejected',
  'settings.sla': 'Change the request SLA settings',
  'settings.assignment_rule': 'Change the request assignment rule',
  'shifts.rules': 'Change the shift window rules',
  'shifts.exceptions.create': 'Grant a shift exception',
  'documents.upload': 'Upload a general company document',
  'agreements.upload': 'Upload a signed company agreement',
  'contracts.upload': 'Upload a signed contract scan',
  'companies.create': 'Create a partner company account',
  'companies.status': 'Suspend, restrict or reactivate a partner company',
  'companies.applications.decide': 'Record a decision on a company application',
  'complaints.record': 'Record a complaint on a customer\'s or company\'s behalf',
  'complaints.review': 'Open a complaint and record the desk\'s first response',
  'complaints.close': 'Close a complaint and record whether the company was at fault',
  'commissions.versions': 'Record a new version of an agreement\'s commission rule',
  'programs.create': 'Create a company program',
  'programs.approve': 'Approve a company program',
  'trips.reserve': 'Reserve seats on a trip',
  'sales.reassign': 'Move a customer to another sales employee',
  'sales.targets': 'Change a sales employee\'s monthly target',
  'payouts.approve': 'Approve a commission payout against the employee commission',
  'payouts.create': 'Record a commission payout against the commissions it draws on',
  'payouts.delete': 'Delete a draft commission payout that was not approved',
  'imports.batches': 'Record, validate and commit a bulk import batch',
  'invitations.create': 'Invite a new account by phone number',
  'invitations.accept': 'Accept an invitation and name the user it created',
  'invitations.revoke': 'Revoke an invitation that was not accepted'
};

function isKnownCapability(key) {
  return Object.prototype.hasOwnProperty.call(CAPABILITIES, key);
}

function capabilityError(key, scope) {
  const err = new Error('This action is not available on this account.');
  err.code = 'CAPABILITY_HIDDEN';
  err.status = 403;
  err.capability = key;
  err.scope = scope || null;
  return err;
}

/**
 * Denying one capability for one person, optionally for one row only.
 * `scope` is the row id the denial covers; NULL or '*' denies it outright.
 */
function denies(userId, capability, scope) {
  const rows = db.prepare(
    `SELECT capability_scope FROM hidden_ui_items
      WHERE user_id = ? AND capability = ? AND shown_at IS NULL`
  ).all(userId, capability);
  if (!rows.length) return false;
  if (!scope) return rows.some((r) => !r.capability_scope || r.capability_scope === '*');
  return rows.some((r) => r.capability_scope === scope || !r.capability_scope || r.capability_scope === '*');
}

/** The guard every protected route calls. Throws when the capability is hidden. */
/**
 * WHERE THE GRANT STORE IS IN FORCE, AND WHERE IT IS NOT YET.
 *
 * Sabry's rule is that a regular administrator holds only what the Super Admin
 * granted. The store is built; the default is being flipped one route group at a
 * time, so each piece lands green and can be reversed on its own. A capability on
 * this list needs a live grant from anyone who is not the Super Admin. A capability
 * off the list is still allowed unless denied, which is the old default.
 *
 * Sales first, then the accounts portal, then the admin console.
 */
/**
 * NEVER GRANTABLE.
 *
 * Sabry's matrix: these are the Super Admin's own decisions, and no grant can hand
 * them out. The refusal is on the tier, before the grant check, so a granted
 * administrator is refused with the tier rule rather than told they lack a
 * permission. This is the one place the list lives, so a route that checks any of
 * these is covered without repeating the gate.
 */
const SUPER_ADMIN_ONLY_CAPABILITIES = new Set([
  // Sabry's matrix, exactly: the decisions he keeps for himself
  'settings.assignment_rule',   // how requests are distributed
  'settings.sla',               // the request deadline
  'shifts.rules',               // shift windows
  'shifts.exceptions.create',   // granting a shift exception
  'shifts.exceptions.revoke',   // taking one back
  'users.status',               // changing an account's status, one or in bulk
  'imports.batches',            // bulk import
  'instalments.mark_overdue',   // moving instalments to overdue
  'payouts.create',             // recording a commission payout
  // and the ones already his before the matrix
  'accounts.approve',
  'agreements.upload',
  'companies.applications.decide',
  'disputes.resolve',
  'payments.correct',
  'sessions.revoke',
  'permissions.decide',
  'permissions.revoke'
]);

const ENFORCED_CAPABILITIES = new Set(
  Object.keys(CAPABILITIES).filter((c) =>
    // Two capabilities are decided by the creation grant instead of by the store,
    // because Sabry's rule for them is a separate flag the Super Admin sets per
    // administrator. Enforcing them here as well would mean a granted
    // administrator also needs a capability row, and the rule says the flag is it.
    c !== 'users.create' && c !== 'companies.create')
);

/**
 * A capability is decided here, in this order: the Super Admin holds everything by
 * tier; anyone else needs a live grant for the capabilities the store enforces; and
 * a denial row refuses even where a grant exists.
 */
function requireCapability(user, capability, scope, what) {
  if (!user || !user.id) return true;
  // The tier first, always: a capability no grant can hand out is refused with the
  // tier rule, not with "you lack a permission inside this route".
  if (user.role !== 'super_admin' && SUPER_ADMIN_ONLY_CAPABILITIES.has(capability)) {
    recordActivity({
      actorUserId: user.id,
      entityType: 'capability',
      entityId: capability + (scope ? ':' + scope : ''),
      action: 'capability_tier_refused',
      description: 'Super Admin only: ' + capability + (what ? ' (' + what + ')' : '')
    });
    const err = new Error('هذا القرار لمدير النظام الأعلى وحده.');
    err.code = 'SUPER_ADMIN_REQUIRED';
    err.status = 403;
    err.capability = capability;
    throw err;
  }
  if (user.role !== 'super_admin' && ENFORCED_CAPABILITIES.has(capability)) {
    const granted = require('./permissionsRepo').hasGrant(user.id, capability, scope || null);
    if (!granted) {
      recordActivity({
        actorUserId: user.id,
        entityType: 'capability',
        entityId: capability + (scope ? ':' + scope : ''),
        action: 'capability_not_granted',
        description: 'Not granted ' + capability + (scope ? ' on ' + scope : '') + (what ? ' (' + what + ')' : '')
      });
      const err = new Error('هذه الصلاحية لم تُمنح لهذا الحساب.');
      err.code = 'CAPABILITY_NOT_GRANTED';
      err.status = 403;
      err.capability = capability;
      err.scope = scope || null;
      throw err;
    }
  }
  if (!denies(user.id, capability, scope)) return true;
  recordActivity({
    actorUserId: user.id,
    entityType: 'capability',
    entityId: capability + (scope ? ':' + scope : ''),
    action: 'capability_refused',
    description: 'Refused ' + capability + (scope ? ' on ' + scope : '') + (what ? ' (' + what + ')' : '')
  });
  throw capabilityError(capability, scope);
}

/** Rows a person may not see because a row-level denial covers them. */
function hiddenScopesFor(userId, capability) {
  return db.prepare(
    `SELECT capability_scope FROM hidden_ui_items
      WHERE user_id = ? AND capability = ? AND shown_at IS NULL AND capability_scope IS NOT NULL`
  ).all(userId, capability).map((r) => r.capability_scope).filter((s) => s && s !== '*');
}

module.exports = { ENFORCED_CAPABILITIES, SUPER_ADMIN_ONLY_CAPABILITIES, visibilityFor, visibilityBoard, hideForUser, showForUser, deniedRoutesFor, isDenied,
  CAPABILITIES, isKnownCapability, requireCapability, denies, hiddenScopesFor };
