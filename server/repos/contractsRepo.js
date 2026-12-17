/**
 * CONTRACTS REPOSITORY - one contract per booking, its travelers, its versions,
 * and the two ways it can be signed (decision 6 in the schema):
 *   - an uploaded signed scan   (signature_method = 'scanned_upload')
 *   - an electronic signature   (signature_method = 'electronic')
 *
 * Decision 4: exactly one contract per booking. A family travelling together is
 * still one contract; the family members live in contract_travelers as a
 * snapshot, because a signed paper cannot be rewritten afterwards.
 *
 * Every change that produces a document (a scan, a re-issue, a signature)
 * writes a contract_versions row, so the history of what was sent and signed is
 * recoverable. The current document path also stays on the contract itself.
 */
const { db, nowIso, newId } = require('../database');
const ops = require('./opsRepo');

const STATUSES = ['draft', 'sent', 'signed', 'cancelled'];
const METHODS = ['scanned_upload', 'electronic'];

function contractNumber(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const base = 'MQT-CTR-' + y + m + d + '-';
  // Same shape as the number bookingsRepo writes when a booking is created, and
  // checked against the table so two contracts cannot draw the same number.
  const free = (ref) => !db.prepare('SELECT 1 AS x FROM contracts WHERE contract_number = ?').get(ref);
  for (let attempt = 0; attempt < 50; attempt++) {
    const ref = base + Math.floor(1000 + Math.random() * 9000);
    if (free(ref)) return ref;
  }
  for (let attempt = 0; attempt < 50; attempt++) {
    const ref = base + Math.floor(100000 + Math.random() * 900000);
    if (free(ref)) return ref;
  }
  return base + Date.now().toString().slice(-7);
}

/**
 * A contract going out and a contract coming back signed are real events: the
 * customer hears about the first, and the admins hear about both.
 */
function notifyContract(contractId, kind) {
  try {
    const c = getContract(contractId);
    if (!c) return;
    const booking = db.prepare('SELECT person_id, reference FROM bookings WHERE id = ?').get(c.booking_id) || {};
    const customerIds = ops.userIdsForPerson(booking.person_id);
    const adminIds = ops.adminUserIds();
    if (kind === 'sent') {
      ops.notifyUsers(customerIds, {
        portal: 'customer', category: 'contract',
        titleAr: 'عقدك جاهز للتوقيع',
        titleEn: 'Your contract is ready to sign',
        bodyAr: 'عقد الرحلة ' + c.contract_number + ' بانتظار توقيعك.',
        bodyEn: 'Contract ' + c.contract_number + ' is waiting for your signature.',
        entityType: 'contract', entityId: c.id, actionUrl: '/my-account.html',
        priority: 'high', requiresAction: 1
      });
      return;
    }
    const how = c.signature_method === 'electronic' ? 'توقيع إلكتروني' : 'نسخة موقعة مرفوعة';
    ops.notifyUsers(customerIds, {
      portal: 'customer', category: 'contract',
      titleAr: 'تم توقيع عقدك',
      titleEn: 'Your contract is signed',
      bodyAr: 'عقد الرحلة ' + c.contract_number + ' موقّع (' + how + ').',
      bodyEn: 'Contract ' + c.contract_number + ' is signed.',
      entityType: 'contract', entityId: c.id, actionUrl: '/my-account.html'
    });
    ops.notifyUsers(adminIds, {
      portal: 'admin', category: 'contract',
      titleAr: 'عقد موقّع',
      titleEn: 'A contract came back signed',
      bodyAr: 'العقد ' + c.contract_number + ' موقّع (' + how + ') — ' + (booking.reference || ''),
      entityType: 'contract', entityId: c.id, actionUrl: '/admin-profits-contracts.html'
    });
  } catch (_) { /* a notification must never fail the signing */ }
}

function travelersOf(contractId) {
  return db.prepare(
    'SELECT id, full_name, passport_number, position FROM contract_travelers WHERE contract_id = ? ORDER BY position ASC'
  ).all(contractId);
}

function versionsOf(contractId) {
  return db.prepare(
    'SELECT id, version, document_path, note, created_at FROM contract_versions WHERE contract_id = ? ORDER BY version DESC'
  ).all(contractId);
}

function hydrate(row) {
  if (!row) return null;
  return Object.assign({}, row, {
    terms: row.terms_json ? safeJson(row.terms_json) : null,
    travelers: travelersOf(row.id),
    versions: versionsOf(row.id)
  });
}

function safeJson(text) {
  try { return JSON.parse(text); } catch (_) { return null; }
}

/** The contract of one booking, with its booking summary, or null. */
function getContractByBooking(bookingId) {
  const row = db.prepare(
    `SELECT ct.*, b.reference AS booking_reference, b.status AS booking_status, b.travelers_count,
            c.name_ar AS company_ar, c.name_en AS company_en,
            pr.title_ar AS program_ar, pr.title_en AS program_en
       FROM contracts ct
       LEFT JOIN bookings b ON b.id = ct.booking_id
       LEFT JOIN companies c ON c.id = b.company_id
       LEFT JOIN programs pr ON pr.id = b.program_id
      WHERE ct.booking_id = ?`
  ).get(bookingId);
  return hydrate(row);
}

function getContract(id) {
  const row = db.prepare(
    `SELECT ct.*, b.reference AS booking_reference, b.status AS booking_status, b.travelers_count,
            c.name_ar AS company_ar, c.name_en AS company_en,
            pr.title_ar AS program_ar, pr.title_en AS program_en
       FROM contracts ct
       LEFT JOIN bookings b ON b.id = ct.booking_id
       LEFT JOIN companies c ON c.id = b.company_id
       LEFT JOIN programs pr ON pr.id = b.program_id
      WHERE ct.id = ?`
  ).get(id);
  return hydrate(row);
}

/**
 * The admin list. Filters are optional; everything is returned newest first so
 * a contract that just came back signed is at the top.
 */
function listContracts(filters = {}) {
  const where = [];
  const params = [];
  if (filters.status) { where.push('ct.status = ?'); params.push(String(filters.status)); }
  if (filters.bookingId) { where.push('ct.booking_id = ?'); params.push(String(filters.bookingId)); }
  if (filters.companyId) { where.push('b.company_id = ?'); params.push(String(filters.companyId)); }
  if (filters.method) { where.push('ct.signature_method = ?'); params.push(String(filters.method)); }
  if (filters.q) {
    where.push('(ct.contract_number LIKE ? OR b.reference LIKE ? OR c.name_ar LIKE ? OR c.name_en LIKE ? OR pe.full_name LIKE ?)');
    const like = '%' + String(filters.q) + '%';
    params.push(like, like, like, like, like);
  }
  const sql = `
    SELECT ct.id, ct.contract_number, ct.status, ct.signed_at, ct.signature_method,
           ct.document_path, ct.booking_id, ct.created_at, ct.updated_at,
           b.reference AS booking_reference, b.status AS booking_status, b.travelers_count,
           c.id AS company_id, c.name_ar AS company_ar, c.name_en AS company_en,
           pr.title_ar AS program_ar, pr.title_en AS program_en,
           pe.full_name AS customer_name,
           (SELECT count(*) FROM contract_versions v WHERE v.contract_id = ct.id) AS versions_count
      FROM contracts ct
      LEFT JOIN bookings b ON b.id = ct.booking_id
      LEFT JOIN companies c ON c.id = b.company_id
      LEFT JOIN programs pr ON pr.id = b.program_id
      LEFT JOIN persons pe ON pe.id = b.person_id
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY coalesce(ct.signed_at, ct.created_at) DESC`;
  const rows = db.prepare(sql).all(...params);
  return rows.map((r) => Object.assign({}, r, { terms: null }));
}

function writeVersion(contractId, documentPath, note) {
  const next = (db.prepare('SELECT coalesce(max(version), 0) AS v FROM contract_versions WHERE contract_id = ?').get(contractId).v) + 1;
  const id = newId('ctv');
  db.prepare(
    'INSERT INTO contract_versions (id, contract_id, version, document_path, note, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(id, contractId, next, documentPath || null, note || null, nowIso());
  return next;
}

function replaceTravelers(contractId, travelers) {
  if (!Array.isArray(travelers)) return travelersOf(contractId);
  db.prepare('DELETE FROM contract_travelers WHERE contract_id = ?').run(contractId);
  const insert = db.prepare(
    'INSERT INTO contract_travelers (id, contract_id, full_name, passport_number, position) VALUES (?, ?, ?, ?, ?)'
  );
  travelers.forEach((t, idx) => {
    const name = String((t && (t.full_name || t.name)) || '').trim();
    if (!name) return;
    insert.run(newId('ctt'), contractId, name, (t && (t.passport_number || t.passport)) || null, idx + 1);
  });
  return travelersOf(contractId);
}

/**
 * One contract per booking. Called when a booking reaches the contract step;
 * calling it twice returns the existing contract instead of making a second one.
 */
function ensureContract(bookingId, opts = {}) {
  const booking = db.prepare('SELECT id, reference FROM bookings WHERE id = ?').get(bookingId);
  if (!booking) { const e = new Error('BOOKING_NOT_FOUND'); e.status = 404; throw e; }
  const existing = db.prepare('SELECT id FROM contracts WHERE booking_id = ?').get(bookingId);
  if (existing) {
    if (opts.terms || opts.travelers) {
      db.prepare('UPDATE contracts SET terms_json = coalesce(?, terms_json), updated_at = ? WHERE id = ?')
        .run(opts.terms ? JSON.stringify(opts.terms) : null, nowIso(), existing.id);
      if (opts.travelers) replaceTravelers(existing.id, opts.travelers);
      writeVersion(existing.id, null, 'terms or travelers updated');
    }
    return getContract(existing.id);
  }
  const id = newId('ctr');
  db.prepare(
    `INSERT INTO contracts (id, booking_id, contract_number, status, terms_json, created_at, updated_at)
     VALUES (?, ?, ?, 'draft', ?, ?, ?)`
  ).run(id, bookingId, contractNumber(), opts.terms ? JSON.stringify(opts.terms) : null, nowIso(), nowIso());
  if (opts.travelers) replaceTravelers(id, opts.travelers);
  if (opts.terms || opts.travelers) writeVersion(id, null, 'draft created');
  return getContract(id);
}

/** draft -> sent: the contract went out to the customer. */
function markSent(contractId) {
  const c = getContract(contractId);
  if (!c) { const e = new Error('CONTRACT_NOT_FOUND'); e.status = 404; throw e; }
  if (c.status === 'signed') { const e = new Error('ALREADY_SIGNED'); e.status = 409; throw e; }
  if (c.status === 'cancelled') { const e = new Error('CONTRACT_CANCELLED'); e.status = 409; throw e; }
  db.prepare("UPDATE contracts SET status = 'sent', updated_at = ? WHERE id = ?").run(nowIso(), contractId);
  notifyContract(contractId, 'sent');
  return getContract(contractId);
}

/**
 * Sign the contract, by uploaded scan or by electronic signature.
 * Both write a version row and both name the account that signed: the row carries
 * signed_by_user_id and the append-only ledger gets a contract.signed entry. A
 * signature with no account behind it is refused here rather than recorded
 * anonymously, so a future signing path cannot quietly skip the ledger.
 */
function signContract(contractId, payload = {}) {
  const c = getContract(contractId);
  if (!c) { const e = new Error('CONTRACT_NOT_FOUND'); e.status = 404; throw e; }
  const actorUserId = payload.actorUserId || payload.actor_user_id || null;
  if (!actorUserId) { const e = new Error('SIGNER_REQUIRED'); e.status = 400; throw e; }
  const actorRole = payload.actorRole || payload.actor_role || null;
  const auditSignature = (after) => {
    db.prepare(`INSERT INTO audit_log (id, actor_user_id, actor_role, action, entity_type, entity_id,
                                        before_json, after_json, reason, created_at)
      VALUES (?, ?, ?, 'contract.signed', 'contract', ?, ?, ?, ?, ?)`).run(
      newId('aud'), actorUserId, actorRole, contractId,
      JSON.stringify({ status: c.status, signed_at: c.signed_at || null, signature_method: c.signature_method || null }),
      JSON.stringify(after),
      after.reason || null, nowIso());
  };
  if (c.status === 'signed') { const e = new Error('ALREADY_SIGNED'); e.status = 409; throw e; }
  if (c.status === 'cancelled') { const e = new Error('CONTRACT_CANCELLED'); e.status = 409; throw e; }
  const method = String(payload.method || '').trim();
  if (!METHODS.includes(method)) { const e = new Error('INVALID_SIGNATURE_METHOD'); e.status = 400; throw e; }
  if (method === 'scanned_upload') {
    const path = String(payload.document_path || payload.documentPath || '').trim();
    if (!path) { const e = new Error('DOCUMENT_REQUIRED'); e.status = 400; throw e; }
    const at = payload.signed_at || nowIso();
    db.prepare(
      "UPDATE contracts SET status = 'signed', signed_at = ?, signature_method = 'scanned_upload', signed_by_user_id = ?, document_path = ?, updated_at = ? WHERE id = ?"
    ).run(at, actorUserId, path, nowIso(), contractId);
    writeVersion(contractId, path, 'signed scan uploaded');
    auditSignature({ status: 'signed', signed_at: at, signature_method: 'scanned_upload', document_path: path, signed_by_user_id: actorUserId, reason: 'signed scan uploaded' });
    notifyContract(contractId, 'signed');
    return getContract(contractId);
  }
  const signer = String(payload.signature_name || payload.signatureName || '').trim();
  if (!signer) { const e = new Error('SIGNATURE_NAME_REQUIRED'); e.status = 400; throw e; }
  if (payload.terms_accepted === false) { const e = new Error('TERMS_NOT_ACCEPTED'); e.status = 400; throw e; }
  const at = payload.signed_at || nowIso();
  const terms = c.terms ? Object.assign({}, c.terms, {
    signed_by: signer,
    signed_at: at,
    signature_method: 'electronic'
  }) : { signed_by: signer, signed_at: at, signature_method: 'electronic' };
  db.prepare(
    "UPDATE contracts SET status = 'signed', signed_at = ?, signature_method = 'electronic', signed_by_user_id = ?, terms_json = ?, updated_at = ? WHERE id = ?"
  ).run(at, actorUserId, JSON.stringify(terms), nowIso(), contractId);
  writeVersion(contractId, payload.document_path || c.document_path || null, 'signed in the app by ' + signer);
  auditSignature({ status: 'signed', signed_at: at, signature_method: 'electronic', signed_by_user_id: actorUserId, signature_name: signer, reason: 'signed in the app by ' + signer });
  notifyContract(contractId, 'signed');
  return getContract(contractId);
}

/** A re-issued contract (new terms or a corrected scan) becomes a new version. */
function addVersion(contractId, payload = {}) {
  const c = getContract(contractId);
  if (!c) { const e = new Error('CONTRACT_NOT_FOUND'); e.status = 404; throw e; }
  const path = String(payload.document_path || payload.documentPath || '').trim();
  if (!path && !payload.terms && !payload.travelers) {
    const e = new Error('NOTHING_TO_VERSION'); e.status = 400; throw e;
  }
  if (payload.terms) {
    db.prepare('UPDATE contracts SET terms_json = ?, updated_at = ? WHERE id = ?')
      .run(JSON.stringify(payload.terms), nowIso(), contractId);
  }
  if (payload.travelers) replaceTravelers(contractId, payload.travelers);
  if (path) {
    db.prepare('UPDATE contracts SET document_path = ?, updated_at = ? WHERE id = ?').run(path, nowIso(), contractId);
  }
  const version = writeVersion(contractId, path || c.document_path || null, payload.note || null);
  return Object.assign(getContract(contractId), { written_version: version });
}

function cancelContract(contractId, note) {
  const c = getContract(contractId);
  if (!c) { const e = new Error('CONTRACT_NOT_FOUND'); e.status = 404; throw e; }
  if (c.status === 'signed') { const e = new Error('ALREADY_SIGNED'); e.status = 409; throw e; }
  db.prepare("UPDATE contracts SET status = 'cancelled', updated_at = ? WHERE id = ?").run(nowIso(), contractId);
  writeVersion(contractId, null, 'cancelled' + (note ? ': ' + note : ''));
  return getContract(contractId);
}

module.exports = {
  STATUSES,
  METHODS,
  contractNumber,
  getContract,
  getContractByBooking,
  listContracts,
  ensureContract,
  markSent,
  signContract,
  addVersion,
  cancelContract,
  replaceTravelers
};
