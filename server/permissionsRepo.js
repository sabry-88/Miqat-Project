/**
 * THE POSITIVE GRANT STORE
 *
 * Sabry's rule: a new regular administrator starts with no administrative
 * permissions and receives explicit grants from the Super Admin. So a capability
 * is allowed only where a row in permission_grants says so, and the denial list
 * (hidden_ui_items) stays as a second, subtractive filter on top of it. A Super
 * Admin holds every capability by tier and needs no row.
 *
 * The standard sets are rows, not constants, because a set that only exists in
 * code is a permission nobody can review. A set names a role and the capabilities
 * a person in that role needs; the Super Admin applies one set to one account, one
 * press per person, and every application writes its own audit row. Nothing is
 * ever granted automatically at creation.
 *
 * Nothing in this file decides whether a route is allowed: requireCapability does,
 * and it reads this store.
 */
const { db, nowIso, newId } = require('./database');

function fail(code) { const e = new Error(code); e.code = code; return e; }

/** The live grants of one account, newest first, revocations excluded. */
function listGrants(userId) {
  return db.prepare(`
    SELECT g.id, g.capability, g.capability_scope, g.granted_at, g.source_set_id,
           u.name AS granted_by_name, s.title_ar AS source_set_ar, s.title_en AS source_set_en
      FROM permission_grants g
      LEFT JOIN users u ON u.id = g.granted_by_user_id
      LEFT JOIN role_grant_sets s ON s.id = g.source_set_id
     WHERE g.user_id = ? AND g.revoked_at IS NULL
     ORDER BY g.granted_at DESC
  `).all(userId);
}

/** True when this account holds the capability, for every row or for this one. */
function hasGrant(userId, capability, scope = null) {
  if (!userId || !capability) return false;
  const row = db.prepare(`
    SELECT 1 AS ok FROM permission_grants
     WHERE user_id = ? AND capability = ? AND revoked_at IS NULL
       AND (capability_scope IS NULL OR capability_scope = ?)
     LIMIT 1
  `).get(userId, capability, scope || '');
  return !!row;
}

function grant({ userId, capability, scope = null, grantedByUserId = null, sourceSetId = null }) {
  if (!userId) throw fail('USER_REQUIRED');
  if (!capability) throw fail('CAPABILITY_REQUIRED');
  const already = db.prepare(`
    SELECT id FROM permission_grants
     WHERE user_id = ? AND capability = ? AND IFNULL(capability_scope, '') = ? AND revoked_at IS NULL
     LIMIT 1
  `).get(userId, capability, scope || '');
  if (already) return { id: already.id, already: true };
  const id = newId('pg');
  db.prepare(`
    INSERT INTO permission_grants (id, user_id, capability, capability_scope, granted_by_user_id, granted_at, source_set_id)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(id, userId, capability, scope, grantedByUserId, nowIso(), sourceSetId);
  return { id, already: false };
}

/** A revocation keeps the row: who took it away and when is part of the record. */
function revoke({ userId, capability, revokedByUserId = null, scope = null }) {
  const row = db.prepare(`
    SELECT id FROM permission_grants
     WHERE user_id = ? AND capability = ? AND IFNULL(capability_scope, '') = ? AND revoked_at IS NULL
     ORDER BY granted_at DESC LIMIT 1
  `).get(userId, capability, scope || '');
  if (!row) throw fail('GRANT_NOT_FOUND');
  db.prepare('UPDATE permission_grants SET revoked_at = ?, revoked_by_user_id = ? WHERE id = ?')
    .run(nowIso(), revokedByUserId, row.id);
  return row.id;
}

// --- the standard sets -----------------------------------------------------
function listSets() {
  const sets = db.prepare('SELECT * FROM role_grant_sets ORDER BY role_id, title_ar').all();
  return sets.map((s) => ({
    id: s.id,
    role_id: s.role_id,
    title_ar: s.title_ar,
    title_en: s.title_en,
    updated_at: s.updated_at,
    capabilities: db.prepare('SELECT capability FROM role_grant_set_items WHERE set_id = ? ORDER BY capability')
      .all(s.id).map((r) => r.capability)
  }));
}

function getSet(setId) {
  return listSets().find((s) => s.id === setId) || null;
}

/** A set is editable: the rows are the permission, so a change is a row change. */
function updateSetItems({ setId, capabilities, actorUserId = null }) {
  const set = getSet(setId);
  if (!set) throw fail('SET_NOT_FOUND');
  const clean = Array.from(new Set((capabilities || []).filter((c) => typeof c === 'string' && c)));
  db.prepare('DELETE FROM role_grant_set_items WHERE set_id = ?').run(setId);
  const insert = db.prepare('INSERT INTO role_grant_set_items (id, set_id, capability) VALUES (?, ?, ?)');
  clean.forEach((c) => insert.run(newId('rgsi'), setId, c));
  db.prepare('UPDATE role_grant_sets SET updated_at = ? WHERE id = ?').run(nowIso(), setId);
  return { set: getSet(setId), actorUserId };
}

function createSet({ roleId, titleAr, titleEn, capabilities = [], actorUserId = null }) {
  if (!roleId) throw fail('ROLE_REQUIRED');
  const id = newId('rgs');
  db.prepare('INSERT INTO role_grant_sets (id, role_id, title_ar, title_en, updated_at) VALUES (?, ?, ?, ?, ?)')
    .run(id, roleId, titleAr || titleEn || roleId, titleEn || titleAr || roleId, nowIso());
  updateSetItems({ setId: id, capabilities, actorUserId });
  return getSet(id);
}

/**
 * One account, one set, one press. Every capability in the set becomes a grant
 * row that names the set it came from, so a later review can see why it is there.
 */
function applySetToUser({ userId, setId, actorUserId = null }) {
  const set = getSet(setId);
  if (!set) throw fail('SET_NOT_FOUND');
  const made = [];
  set.capabilities.forEach((capability) => {
    const out = grant({ userId, capability, grantedByUserId: actorUserId, sourceSetId: setId });
    if (!out.already) made.push(capability);
  });
  return { set_id: setId, granted: made, skipped: set.capabilities.length - made.length };
}

/**
 * THE STANDARD SETS, AND THE DEMO SEED
 *
 * The capabilities in each set are the ones the routes those roles use actually
 * check, read out of the server rather than guessed: the sales set is what the
 * sales routes ask for, the accounts set is what the accounts routes ask for.
 *
 * seedDemoSets exists only for a seeded database. It refuses to touch any account
 * that is not flagged as demo, so the seeding path cannot become the policy: this
 * is not how a real person gets permissions. A real person gets them from the Super
 * Admin applying a set to that one account, and nothing else.
 */
const STANDARD_SETS = [
  {
    id: 'rgs_standard_sales_employee',
    role_id: 'sales_employee',
    title_ar: 'صلاحيات موظف المبيعات',
    title_en: 'Sales employee standard',
    // Sabry: a sales employee may record a complaint on a customer's or a company's
    // behalf. Recording only: closing one, recording the company's fault, or touching
    // a record that is not theirs is not in this set.
    capabilities: ['sales.permission_requests.create', 'sales.customers.cancel', 'complaints.record']
  },
  {
    // Sabry's matrix, exactly these eight and nothing else. Two of them are
    // cumulative with the creation grant: creating a partner company needs this
    // capability and the separate creation flag, and the flag refuses first.
    id: 'rgs_standard_admin',
    role_id: 'admin',
    title_ar: 'صلاحيات المدير الإداري',
    title_en: 'Regular administrator standard',
    capabilities: [
      'requests.assign',        // reassign a request between staff
      'followups.complete',     // close a follow-up
      'complaints.record',      // file a complaint on a customer's or company's behalf
      'complaints.review',      // open a complaint and record its first response
      'complaints.close',       // close a complaint and record the company's fault
      'documents.upload',       // upload a company document
      'contracts.upload',       // upload a signed contract scan
      'companies.create'        // create a partner company with its account
    ]
  },
  {
    id: 'rgs_standard_accounts_employee',
    role_id: 'accounts_employee',
    title_ar: 'صلاحيات موظف الحسابات',
    title_en: 'Accounts employee standard',
    capabilities: ['accounts.profile.read', 'accounts.profile.write', 'accounts.profile.sessions',
      'payments.verify', 'refunds.decide', 'refunds.transfer', 'payroll.run', 'payroll.approve',
      'settlements.prepare', 'settlements.execute', 'settlements.confirm']
  }
];

function ensureStandardSets() {
  STANDARD_SETS.forEach((set) => {
    const row = db.prepare('SELECT id FROM role_grant_sets WHERE id = ?').get(set.id);
    if (!row) {
      db.prepare('INSERT INTO role_grant_sets (id, role_id, title_ar, title_en, updated_at) VALUES (?, ?, ?, ?, ?)')
        .run(set.id, set.role_id, set.title_ar, set.title_en, nowIso());
      const insert = db.prepare('INSERT INTO role_grant_set_items (id, set_id, capability) VALUES (?, ?, ?)');
      set.capabilities.forEach((c) => insert.run(newId('rgsi'), set.id, c));
    }
  });
  return STANDARD_SETS;
}

function seedDemoSets({ actorUserId = null } = {}) {
  ensureStandardSets();
  const applied = [];
  STANDARD_SETS.forEach((set) => {
    const roleIds = set.role_id === 'sales_employee' ? ['sales_employee', 'sales_agent'] : ['accounts_employee', 'accountant'];
    const marks = roleIds.map(() => '?').join(',');
    const rows = db.prepare('SELECT id, role, is_demo FROM users WHERE role IN (' + marks + ')').all(...roleIds);
    rows.forEach((row) => {
      // The guard that keeps the seed from becoming the policy.
      if (Number(row.is_demo) !== 1) throw fail('SEED_REFUSED_NON_DEMO_ACCOUNT');
      const out = applySetToUser({ userId: row.id, setId: set.id, actorUserId });
      applied.push({ user_id: row.id, role: row.role, granted: out.granted.length });
    });
  });
  return applied;
}

module.exports = {
  listGrants, hasGrant, grant, revoke,
  listSets, getSet, createSet, updateSetItems, applySetToUser,
  STANDARD_SETS, ensureStandardSets, seedDemoSets
};
