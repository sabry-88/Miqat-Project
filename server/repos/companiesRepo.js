/**
 * COMPANIES REPOSITORY - companies, applications, company users, agreements,
 * commission rates and staff profiles.
 */
const { db, nowIso, newId, tx } = require('../database');

// --- companies -------------------------------------------------------------
function createCompany({ id = null, nameAr, nameEn = null, licenseNumber = null, licenseExpiresOn = null,
                        commercialRegistry = null, responsiblePerson = null, phone = null, email = null,
                        whatsapp = null, governorate = null, address = null, status = 'active',
                        defaultDepositPercent = 30, maxInstallments = 3, partnershipLevel = 'standard' }) {
  const cid = id || newId('cmp');
  db.prepare(`
    INSERT INTO companies (id, name_ar, name_en, license_number, license_expires_on, commercial_registry,
                           responsible_person, phone, email, whatsapp, governorate, address, status,
                           default_deposit_percent, max_installments, partnership_level, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(cid, nameAr, nameEn, licenseNumber, licenseExpiresOn, commercialRegistry, responsiblePerson,
         phone, email, whatsapp, governorate, address, status, defaultDepositPercent, maxInstallments,
         partnershipLevel, nowIso(), nowIso());
  return getCompany(cid);
}

function getCompany(id) {
  if (!id) return null;
  return db.prepare('SELECT * FROM companies WHERE id = ?').get(id) || null;
}

function getCompanyByLicense(licenseNumber) {
  if (!licenseNumber) return null;
  return db.prepare('SELECT * FROM companies WHERE license_number = ?').get(licenseNumber) || null;
}

function listCompanies() {
  return db.prepare('SELECT * FROM companies ORDER BY created_at DESC').all();
}

function updateCompany(id, fields = {}) {
  const allowed = ['name_ar', 'name_en', 'license_number', 'license_expires_on', 'commercial_registry',
                   'responsible_person', 'phone', 'email', 'whatsapp', 'governorate', 'address',
                   'status', 'default_deposit_percent', 'max_installments', 'partnership_level'];
  const sets = [];
  const values = [];
  for (const key of allowed) {
    if (fields[key] !== undefined) { sets.push(key + ' = ?'); values.push(fields[key]); }
  }
  if (!sets.length) return getCompany(id);
  sets.push('updated_at = ?');
  values.push(nowIso());
  values.push(id);
  db.prepare('UPDATE companies SET ' + sets.join(', ') + ' WHERE id = ?').run(...values);
  return getCompany(id);
}

// --- company users ---------------------------------------------------------
function linkUserToCompany(companyId, userId, roleInCompany = 'owner', isPrimary = 1) {
  const existing = db.prepare('SELECT id FROM company_users WHERE company_id = ? AND user_id = ?').get(companyId, userId);
  if (existing) {
    db.prepare('UPDATE company_users SET role_in_company = ?, is_primary = ? WHERE id = ?')
      .run(roleInCompany, isPrimary ? 1 : 0, existing.id);
    return existing.id;
  }
  const id = newId('cmu');
  db.prepare(`
    INSERT INTO company_users (id, company_id, user_id, role_in_company, is_primary, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(id, companyId, userId, roleInCompany, isPrimary ? 1 : 0, nowIso());
  return id;
}

function getCompanyOfUser(userId) {
  if (!userId) return null;
  return db.prepare(`
    SELECT c.* FROM company_users cu JOIN companies c ON c.id = cu.company_id
    WHERE cu.user_id = ? ORDER BY cu.is_primary DESC, cu.created_at ASC LIMIT 1
  `).get(userId) || null;
}

function listUsersOfCompany(companyId) {
  return db.prepare(`
    SELECT u.* FROM company_users cu JOIN users u ON u.id = cu.user_id
    WHERE cu.company_id = ? ORDER BY cu.is_primary DESC
  `).all(companyId);
}

// --- applications ----------------------------------------------------------
function createApplication({ id = null, applicantPersonId, companyId = null, proposedNameAr, proposedNameEn = null,
                             licenseNumber = null, commercialRegistry = null, responsiblePerson = null,
                             phone = null, email = null, status = 'submitted', notes = null,
                             submittedAt = null }) {
  const aid = id || newId('app');
  const at = nowIso();
  db.prepare(`
    INSERT INTO company_applications (id, applicant_person_id, company_id, proposed_name_ar, proposed_name_en,
                                      license_number, commercial_registry, responsible_person, phone, email,
                                      status, submitted_at, notes, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(aid, applicantPersonId, companyId, proposedNameAr, proposedNameEn, licenseNumber, commercialRegistry,
         responsiblePerson, phone, email, status, submittedAt || (status === 'draft' ? null : at), notes, at, at);
  return getApplication(aid);
}

function getApplication(id) {
  if (!id) return null;
  return db.prepare('SELECT * FROM company_applications WHERE id = ?').get(id) || null;
}

function getLatestApplicationForPerson(personId) {
  if (!personId) return null;
  return db.prepare(`
    SELECT * FROM company_applications WHERE applicant_person_id = ?
    ORDER BY created_at DESC LIMIT 1
  `).get(personId) || null;
}

function updateApplicationStatus(id, status, { reviewerUserId = null, notes = null } = {}) {
  const before = getApplication(id);
  if (!before) return null;
  db.prepare(`
    UPDATE company_applications SET status = ?, reviewed_by_user_id = ?, reviewed_at = ?, notes = COALESCE(?, notes), updated_at = ?
    WHERE id = ?
  `).run(status, reviewerUserId, nowIso(), notes, nowIso(), id);
  db.prepare(`
    INSERT INTO company_application_history (id, application_id, from_status, to_status, actor_user_id, note, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(newId('cah'), id, before.status, status, reviewerUserId, notes, nowIso());
  return getApplication(id);
}

// Sabry's rule: a licence that matches an existing company creates no duplicate
// and is not auto-linked by name. The application waits for the Super Admin with
// the reason recorded on it. WHICH state it waits in is not settled yet - his own
// queue state, or the ordinary under-review state - so it is one constant here:
// change this line when he answers, and nothing else moves.
const LICENCE_CONFLICT_STATUS = 'license_review';

function flagLicenceConflict(applicationId, { matchedCompanyId = null, actorUserId = null, note = null } = {}) {
  const before = getApplication(applicationId);
  if (!before) return null;
  const text = 'ترخيص مطابق لشركة قائمة' + (matchedCompanyId ? ' (' + matchedCompanyId + ')' : '') +
    (note ? ' — ' + note : '') + ' — بانتظار قرار مدير النظام الأعلى';
  const at = nowIso();
  db.prepare(`
    UPDATE company_applications
       SET status = ?, notes = ?, reviewed_by_user_id = COALESCE(?, reviewed_by_user_id), reviewed_at = ?, updated_at = ?
     WHERE id = ?
  `).run(LICENCE_CONFLICT_STATUS, text, actorUserId, at, at, applicationId);
  db.prepare(`
    INSERT INTO company_application_history (id, application_id, from_status, to_status, actor_user_id, note, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(newId('cah'), applicationId, before.status, LICENCE_CONFLICT_STATUS, actorUserId, text, at);
  return getApplication(applicationId);
}

function linkApplicationToCompany(applicationId, companyId) {
  db.prepare('UPDATE company_applications SET company_id = ?, updated_at = ? WHERE id = ?')
    .run(companyId, nowIso(), applicationId);
}

// --- agreements and commission rates --------------------------------------
function createAgreement({ id = null, companyId, scope = 'company', programId = null, tripId = null, offerId = null,
                           title, contractNumber = null, status = 'active', effectiveFrom, effectiveTo = null,
                           signedAt = null, documentPath = null, createdByUserId = null }) {
  const gid = id || newId('agr');
  db.prepare(`
    INSERT INTO agreements (id, company_id, scope, program_id, trip_id, offer_id, title, contract_number,
                            status, effective_from, effective_to, signed_at, document_path, created_by_user_id,
                            created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(gid, companyId, scope, programId, tripId, offerId, title, contractNumber, status,
         effectiveFrom, effectiveTo, signedAt, documentPath, createdByUserId, nowIso(), nowIso());
  return getAgreement(gid);
}

/**
 * Approve a draft agreement: draft becomes active, which is what puts the
 * commission rate in force and publishes the agreement to Accounts. The change
 * is written to agreement_history with the person who approved it.
 */
function approveAgreement(id, { actorUserId = null, note = null } = {}) {
  const agreement = getAgreement(id);
  if (!agreement) return null;
  if (agreement.status === 'active') return agreement;
  if (agreement.status !== 'draft') throw new Error('ONLY_A_DRAFT_AGREEMENT_CAN_BE_APPROVED');
  // Activation is not signing. An agreement with no signature date on it has
  // not been signed by anybody, and it may not be put in force as if it had.
  if (!agreement.signed_at) throw new Error('AGREEMENT_NOT_SIGNED');
  db.prepare('UPDATE agreements SET status = ?, updated_at = ? WHERE id = ?').run('active', nowIso(), agreement.id);
  db.prepare(`
    INSERT INTO agreement_history (id, agreement_id, action, from_status, to_status, note, actor_user_id, created_at)
    VALUES (?, ?, 'activated', ?, ?, ?, ?, ?)
  `).run(newId('agh'), agreement.id, agreement.status, 'active', note || 'اعتماد الاتفاقية', actorUserId, nowIso());
  return getAgreement(agreement.id);
}

function getAgreement(id) {
  if (!id) return null;
  return db.prepare('SELECT * FROM agreements WHERE id = ?').get(id) || null;
}

function getCompanyAgreement(companyId) {
  if (!companyId) return null;
  return db.prepare(`
    SELECT * FROM agreements WHERE company_id = ? AND scope = 'company'
    ORDER BY (status = 'active') DESC, effective_from DESC LIMIT 1
  `).get(companyId) || null;
}

function listAgreements(companyId = null) {
  if (companyId) return db.prepare('SELECT * FROM agreements WHERE company_id = ? ORDER BY effective_from DESC').all(companyId);
  return db.prepare('SELECT * FROM agreements ORDER BY effective_from DESC').all();
}

function addCommissionRule({ id = null, agreementId, rateBp, base = 'booking_value', minPiastres = null,
                             maxPiastres = null, effectiveFrom, effectiveTo = null, createdByUserId = null }) {
  const rid = id || newId('acr');
  db.prepare(`
    INSERT INTO agreement_commission_rules (id, agreement_id, rate_bp, base, min_piastres, max_piastres,
                                            effective_from, effective_to, created_by_user_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(rid, agreementId, rateBp, base, minPiastres, maxPiastres, effectiveFrom, effectiveTo, createdByUserId, nowIso());
  db.prepare(`
    INSERT INTO agreement_history (id, agreement_id, action, to_status, new_rate_bp, actor_user_id, created_at)
    VALUES (?, ?, 'rate_changed', (SELECT status FROM agreements WHERE id = ?), ?, ?, ?)
  `).run(newId('agh'), agreementId, agreementId, rateBp, createdByUserId, nowIso());
  return db.prepare('SELECT * FROM agreement_commission_rules WHERE id = ?').get(rid);
}

/**
 * A NEW VERSION OF A COMMISSION RULE
 *
 * Sabry's rule: every new version carries an explicit effective date, the
 * version it replaces ends the day before that date, and no two versions of the
 * same rule under the same agreement may overlap in time. Commissions already
 * posted are never recalculated from this alone - nothing here touches a
 * commission, a booking or a posted amount.
 *
 * So the caller gives one date. The end date of the previous version is derived
 * here, never typed: a date that lands inside an existing version's window is
 * refused rather than saved, which is how an overlap would otherwise get in.
 */
function dayBefore(isoDate) {
  const d = new Date(String(isoDate).slice(0, 10) + 'T00:00:00.000Z');
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

function addRuleVersion({ agreementId, rateBp, effectiveFrom, createdByUserId = null }) {
  const day = String(effectiveFrom || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('EFFECTIVE_DATE_REQUIRED');
  const rate = Number(rateBp);
  if (!Number.isInteger(rate) || rate < 0 || rate > 10000) throw new Error('INVALID_COMMISSION_RATE');
  if (!getAgreement(agreementId)) throw new Error('AGREEMENT_NOT_FOUND');
  // The versions of one agreement form a timeline. Only the newest one is open,
  // and a new version may start after it began (which closes it the day before).
  // A date that falls on or before the newest version's start lands inside the
  // window an earlier version already holds, and that is the overlap to refuse.
  const latest = db.prepare(`
    SELECT id, effective_from, effective_to FROM agreement_commission_rules
    WHERE agreement_id = ? ORDER BY effective_from DESC LIMIT 1
  `).get(agreementId);
  if (latest && day <= String(latest.effective_from).slice(0, 10)) {
    const covering = db.prepare(`
      SELECT id, effective_from, effective_to FROM agreement_commission_rules
      WHERE agreement_id = ? AND effective_from <= ? AND (effective_to IS NULL OR effective_to >= ?)
      ORDER BY effective_from DESC LIMIT 1
    `).get(agreementId, day, day) || latest;
    const e = new Error('RULE_WINDOW_OVERLAP');
    e.code = 'RULE_WINDOW_OVERLAP';
    e.from = covering.effective_from;
    e.to = covering.effective_to;
    throw e;
  }
  const previous = latest && String(latest.effective_from).slice(0, 10) < day ? latest : null;
  return tx(() => {
    if (previous) {
      // The version this one replaces ends the day before it starts. Derived, never typed.
      db.prepare('UPDATE agreement_commission_rules SET effective_to = ? WHERE id = ?').run(dayBefore(day), previous.id);
    }
    return addCommissionRule({
      agreementId, rateBp: rate, effectiveFrom: day, effectiveTo: null, createdByUserId
    });
  });
}

/** The rate that was in force on a given day: this is how a booking gets its rate. */
function getRuleForAgreementAt(agreementId, isoDate) {
  const day = String(isoDate || nowIso()).slice(0, 10);
  return db.prepare(`
    SELECT * FROM agreement_commission_rules
    WHERE agreement_id = ?
      AND effective_from <= ?
      AND (effective_to IS NULL OR effective_to >= ?)
    ORDER BY effective_from DESC LIMIT 1
  `).get(agreementId, day, day) || null;
}

function getCurrentRule(agreementId) {
  return getRuleForAgreementAt(agreementId, nowIso());
}

// --- staff profiles --------------------------------------------------------
function upsertStaffProfile({ userId, employeeCode, departmentAr = null, departmentEn = null,
                              roleTitleAr = null, roleTitleEn = null, whatsapp = null, status = 'active' }) {
  const existing = db.prepare('SELECT * FROM staff_profiles WHERE user_id = ?').get(userId);
  if (existing) {
    db.prepare(`
      UPDATE staff_profiles SET employee_code = COALESCE(?, employee_code), department_ar = COALESCE(?, department_ar),
        department_en = COALESCE(?, department_en), role_title_ar = COALESCE(?, role_title_ar),
        role_title_en = COALESCE(?, role_title_en), whatsapp = COALESCE(?, whatsapp), status = COALESCE(?, status),
        updated_at = ?
      WHERE user_id = ?
    `).run(employeeCode, departmentAr, departmentEn, roleTitleAr, roleTitleEn, whatsapp, status, nowIso(), userId);
    return db.prepare('SELECT * FROM staff_profiles WHERE user_id = ?').get(userId);
  }
  const id = newId('stf');
  db.prepare(`
    INSERT INTO staff_profiles (id, user_id, employee_code, department_ar, department_en, role_title_ar,
                                role_title_en, whatsapp, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, userId, employeeCode, departmentAr, departmentEn, roleTitleAr, roleTitleEn, whatsapp, status, nowIso(), nowIso());
  return db.prepare('SELECT * FROM staff_profiles WHERE user_id = ?').get(userId);
}

function getStaffProfile(userId) {
  if (!userId) return null;
  return db.prepare('SELECT * FROM staff_profiles WHERE user_id = ?').get(userId) || null;
}

function nextEmployeeCode(prefix) {
  const rows = db.prepare("SELECT employee_code FROM staff_profiles WHERE employee_code LIKE ? ORDER BY employee_code DESC LIMIT 1")
    .all(prefix + '-%');
  if (!rows.length) return prefix + '-2026-001';
  const last = rows[0].employee_code.split('-').pop();
  const n = String(Number(last) + 1).padStart(3, '0');
  return prefix + '-2026-' + n;
}

module.exports = {
  createCompany, getCompany, getCompanyByLicense, listCompanies, updateCompany,
  addRuleVersion, dayBefore,
  linkUserToCompany, getCompanyOfUser, listUsersOfCompany,
  createApplication, getApplication, getLatestApplicationForPerson, updateApplicationStatus, linkApplicationToCompany,
  flagLicenceConflict, LICENCE_CONFLICT_STATUS,
  createAgreement, getAgreement, approveAgreement, getCompanyAgreement, listAgreements, addCommissionRule,
  getRuleForAgreementAt, getCurrentRule,
  upsertStaffProfile, getStaffProfile, nextEmployeeCode
};
