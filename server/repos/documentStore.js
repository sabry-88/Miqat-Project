/**
 * DOCUMENT STORE
 *
 * The bytes behind the documents table, and the two uploaders the business has:
 *
 *   - an administrator uploads Miqat's own documents. They are stored with
 *     owner_type 'internal_request' and owner_id 'miqat' (the documents table's
 *     owner vocabulary has no separate word for the platform itself, and its
 *     CHECK constraint cannot be widened on a database that already exists).
 *   - a contracted company uploads the documents that concern it, from inside
 *     its own portal. The owner is always the company of the signed-in session,
 *     never a value the request supplies, so a company can only ever see and
 *     upload its own files.
 *
 * Files live in a folder inside the project (data/documents by default) and are
 * never served as static files: every read goes through a route that checks the
 * owner first.
 */
const fs = require('fs');
const path = require('path');
const { db } = require('../database');

const ROOT_DIR = path.join(__dirname, '..', '..');

const ALLOWED_MIME = {
  'application/pdf': '.pdf',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.ms-excel': '.xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
  'text/plain': '.txt',
  'text/csv': '.csv'
};

const MAX_BYTES = 10 * 1024 * 1024;

const KINDS = [
  'license', 'commercial_registry', 'passport', 'visa', 'contract', 'receipt',
  'transfer_proof', 'expense_invoice', 'program_document', 'other'
];

const OWNER_TYPES = ['company', 'internal_request'];

// Miqat's own documents: uploaded by the administrator, never by a company.
const MIQAT = { owner_type: 'internal_request', owner_id: 'miqat' };

function storeDir() {
  return process.env.MIQAT_DOCUMENTS_DIR || path.join(ROOT_DIR, 'data', 'documents');
}

function fail(code, message, status) {
  const err = new Error(message || code);
  err.code = code;
  err.status = status || 400;
  return err;
}

function safeSegment(value) {
  const clean = String(value == null ? '' : value).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 60);
  return clean || 'x';
}

// The name the uploader gave the file, kept readable in the stored path so the
// page can show it back. Only letters, digits, dashes and underscores survive.
function safeFileLabel(name, ext) {
  const base = String(name || '').replace(/\.[^.\/\\]*$/, '');
  const cleaned = base.replace(/[^\p{L}\p{N}_-]+/gu, '_').replace(/^_+|_+$/g, '').slice(0, 60);
  return (cleaned || 'document') + ext;
}

function newId() {
  return 'doc_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
}

function get(id) {
  return db.prepare(
    `SELECT d.id, d.owner_type, d.owner_id, d.kind, d.file_path, d.mime_type, d.byte_size,
            d.uploaded_by_user_id, d.created_at,
            COALESCE(d.review_status, 'approved') AS review_status,
            d.reviewed_by_user_id, d.reviewed_at,
            d.review_started_at, d.review_started_by_user_id,
            rs.name AS review_started_by_name,
            u.name AS uploader_name, u.name_en AS uploader_name_en,
            u.role AS uploader_role,
            rv.name AS reviewer_name
       FROM documents d
       LEFT JOIN users u ON u.id = d.uploaded_by_user_id
       LEFT JOIN users rv ON rv.id = d.reviewed_by_user_id
       LEFT JOIN users rs ON rs.id = d.review_started_by_user_id
      WHERE d.id = ?`
  ).get(String(id || ''));
}

function list(ownerType, ownerId, limit = 200) {
  return db.prepare(
    `SELECT d.id, d.owner_type, d.owner_id, d.kind, d.file_path, d.mime_type, d.byte_size,
            d.uploaded_by_user_id, d.created_at,
            COALESCE(d.review_status, 'approved') AS review_status,
            d.reviewed_by_user_id, d.reviewed_at,
            u.name AS uploader_name, u.name_en AS uploader_name_en,
            u.role AS uploader_role,
            rv.name AS reviewer_name
       FROM documents d
       LEFT JOIN users u ON u.id = d.uploaded_by_user_id
       LEFT JOIN users rv ON rv.id = d.reviewed_by_user_id
      WHERE d.owner_type = ? AND d.owner_id = ?
      ORDER BY d.created_at DESC
      LIMIT ?`
  ).all(String(ownerType), String(ownerId), Number(limit) || 200);
}

/**
 * Write one file and record it.
 *
 * input: { ownerType, ownerId, kind, filename, data (a data: URL), uploadedByUserId, actorRole }
 */
function save(input) {
  const ownerType = String((input && input.ownerType) || '');
  const ownerId = String((input && input.ownerId) || '');
  if (OWNER_TYPES.indexOf(ownerType) === -1) throw fail('INVALID_OWNER_TYPE');
  if (!ownerId) throw fail('OWNER_REQUIRED');
  const kind = String((input && input.kind) || 'other');
  if (KINDS.indexOf(kind) === -1) throw fail('INVALID_KIND');

  const raw = String((input && (input.data || input.file)) || '');
  const match = raw.match(/^data:([A-Za-z0-9.+\/-]+);base64,(.+)$/);
  if (!match) throw fail('INVALID_FILE_DATA');
  const mime = match[1].toLowerCase();
  const ext = ALLOWED_MIME[mime];
  if (!ext) throw fail('UNSUPPORTED_FILE_TYPE');
  const buffer = Buffer.from(match[2], 'base64');
  if (!buffer.length) throw fail('EMPTY_FILE');
  if (buffer.length > MAX_BYTES) throw fail('FILE_TOO_LARGE');

  const id = newId();
  const filename = String((input && input.filename) || id + ext).slice(0, 120);
  const relative = [safeSegment(ownerType), safeSegment(ownerId), id + '__' + safeFileLabel(filename, ext)].join('/');
  const absolute = path.join(storeDir(), relative);
  fs.mkdirSync(path.dirname(absolute), { recursive: true });
  fs.writeFileSync(absolute, buffer);

  const now = new Date().toISOString();
  const uploadedBy = (input && input.uploadedByUserId) || null;

  // Every upload lands as uploaded and waits for a review, the administrator's
  // own included. Putting a file in the repository is not a review of it, and a
  // row that says approved with no reviewer and no reviewed_at is a record of
  // something that never happened. The uploader and the upload time are what the
  // row honestly carries until somebody with the review authority approves it.
  const reviewStatus = 'pending';
  db.prepare(
    `INSERT INTO documents (id, owner_type, owner_id, kind, file_path, mime_type, byte_size, uploaded_by_user_id, review_status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, ownerType, ownerId, kind, relative, mime, buffer.length, uploadedBy, reviewStatus, now);

  db.prepare(
    `INSERT INTO audit_log (id, actor_user_id, actor_role, action, entity_type, entity_id, after_json, reason, created_at)
     VALUES (?, ?, ?, 'document.upload', 'document', ?, ?, ?, ?)`
  ).run('aud_' + id, uploadedBy, (input && input.actorRole) || null, id,
    JSON.stringify({ owner_type: ownerType, owner_id: ownerId, kind: kind, filename: filename, mime_type: mime, byte_size: buffer.length, file_path: relative, review_status: reviewStatus }),
    (input && input.reason) || null, now);

  return get(id);
}

/**
 * The bytes of one document, but only for the owner asking for them.
 * ownerType/ownerId are the caller's scope; a document outside it reads as absent.
 */
function readForOwner(id, ownerType, ownerId) {
  const row = get(id);
  if (!row) return null;
  if (String(row.owner_type) !== String(ownerType) || String(row.owner_id) !== String(ownerId)) return null;
  const absolute = path.join(storeDir(), row.file_path);
  if (!fs.existsSync(absolute)) return null;
  return { row: row, buffer: fs.readFileSync(absolute), mime_type: row.mime_type || 'application/octet-stream' };
}

/**
 * The administrator approves a document a company uploaded. Until then the
 * company sees it as pending; nothing else about the file changes.
 */
// ---------------------------------------------------------------------------
// The review interval
//
// Reading a document used to leave no trace at all. Pressing start writes the
// claim on the document row and opens one staff_task_timings row carrying
// document_id; approving the document closes it with the measured duration.
// A document nobody started reviewing has no timing row, so nothing prints a
// zero for it. What this measures is the duration of recorded reviews, not the
// hours a person worked.
// ---------------------------------------------------------------------------
function startReview(id, actor) {
  const row = get(id);
  if (!row) throw fail('DOCUMENT_NOT_FOUND', 'المستند غير موجود', 404);
  if ((row.review_status || 'approved') === 'approved') {
    throw fail('DOCUMENT_ALREADY_APPROVED', 'المستند معتمد بالفعل', 409);
  }
  const now = new Date().toISOString();
  const open = db.prepare('SELECT id FROM staff_task_timings WHERE document_id = ? AND finished_at IS NULL').get(row.id);
  if (!open) {
    db.prepare('UPDATE documents SET review_started_at = ?, review_started_by_user_id = ? WHERE id = ?')
      .run(now, (actor && actor.id) || null, row.id);
    db.prepare(`INSERT INTO staff_task_timings
      (id, user_id, operation_id, operation_kind, document_id, started_at, finished_at, duration_seconds, sla_due_at, outcome, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(
      'stt_' + Date.now() + '_' + Math.random().toString(16).slice(2, 8),
      (actor && actor.id) || null, null, 'document', row.id, now, null, null, null, null, now
    );
  }
  return get(row.id);
}

function closeReviewInterval(id, at) {
  const open = db.prepare('SELECT * FROM staff_task_timings WHERE document_id = ? AND finished_at IS NULL ORDER BY started_at DESC LIMIT 1').get(id);
  if (!open) return null;
  const seconds = Math.max(0, Math.round((Date.parse(at) - Date.parse(open.started_at)) / 1000));
  db.prepare('UPDATE staff_task_timings SET finished_at = ?, duration_seconds = ?, outcome = ? WHERE id = ?')
    .run(at, seconds, 'completed', open.id);
  return open.id;
}

function approve(id, actor) {
  const row = get(id);
  if (!row) throw fail('DOCUMENT_NOT_FOUND', 'المستند غير موجود', 404);
  if ((row.review_status || 'approved') === 'approved') {
    throw fail('DOCUMENT_ALREADY_APPROVED', 'المستند معتمد بالفعل', 409);
  }
  const now = new Date().toISOString();
  db.prepare("UPDATE documents SET review_status = 'approved', reviewed_by_user_id = ?, reviewed_at = ? WHERE id = ?")
    .run((actor && actor.id) || null, now, row.id);
  closeReviewInterval(row.id, now);
  db.prepare(
    `INSERT INTO audit_log (id, actor_user_id, actor_role, action, entity_type, entity_id, before_json, after_json, reason, created_at)
     VALUES (?, ?, ?, 'document.approve', 'document', ?, ?, ?, ?, ?)`
  ).run('aud_appr_' + row.id, (actor && actor.id) || null, (actor && actor.role) || null, row.id,
    JSON.stringify({ review_status: row.review_status || 'approved' }),
    JSON.stringify({ review_status: 'approved', reviewed_by_user_id: (actor && actor.id) || null }),
    'a company document was approved by the administrator', now);
  return get(row.id);
}

function readAny(id) {
  const row = get(id);
  if (!row) return null;
  const absolute = path.join(storeDir(), row.file_path);
  if (!fs.existsSync(absolute)) return null;
  return { row: row, buffer: fs.readFileSync(absolute), mime_type: row.mime_type || 'application/octet-stream' };
}

module.exports = {
  MIQAT, KINDS, OWNER_TYPES, ALLOWED_MIME, MAX_BYTES,
  storeDir, save, get, list, readForOwner, readAny, approve, safeFileLabel, startReview, closeReviewInterval };
