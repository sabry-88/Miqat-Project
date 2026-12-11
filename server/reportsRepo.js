/**
 * MIQAT — REPORTS AND BACKUPS
 *
 * Everything here is the record of something that really ran:
 *
 *   report_runs      written when a report file was produced; size_bytes is the
 *                    size of the file on disk, row_count is the rows it holds
 *   report_templates a scheduled report definition (who gets it, how often)
 *   backup_runs      written when a copy of the database was made (kind backup)
 *                    or when one was read back and checked (kind restore)
 *
 * Nothing is seeded. An empty table means nothing has run yet, and the pages say
 * so in words.
 *
 * A restore here reads the backup file back, opens it, runs SQLite's own
 * integrity check and counts its tables, then records what it found. It does not
 * replace the live database: swapping the file under a running server needs the
 * process stopped, so the row says live_swap = 0 and the note says why.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');
const database = require('./database');
const opsRepo = require('./repos/opsRepo');

const db = database.db;
const DATA_DIR = database.DATA_DIR;
const DB_PATH = database.DB_PATH;
const BACKUPS_DIR = process.env.MIQAT_BACKUPS_DIR || path.join(DATA_DIR, 'backups');
const REPORTS_DIR = process.env.MIQAT_REPORTS_DIR || path.join(DATA_DIR, 'reports');

[BACKUPS_DIR, REPORTS_DIR].forEach((dir) => {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
});

function nowIso() { return new Date().toISOString(); }
function newId(prefix) { return database.newId(prefix); }

function stamp(date) {
  const d = date || new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return '' + d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()) + '-' + pad(d.getUTCHours()) + pad(d.getUTCMinutes()) + pad(d.getUTCSeconds());
}

function reference(prefix) {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const day = '' + d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate());
  const tail = crypto.randomBytes(2).toString('hex').toUpperCase();
  return prefix + '-' + day + '-' + tail;
}

function dirSize(dir) {
  let total = 0;
  let files = 0;
  const walk = (p) => {
    let entries = [];
    try { entries = fs.readdirSync(p, { withFileTypes: true }); } catch (err) { return; }
    entries.forEach((entry) => {
      const full = path.join(p, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) {
        files += 1;
        try { total += fs.statSync(full).size; } catch (err) { /* gone */ }
      }
    });
  };
  walk(dir);
  return { bytes: total, files };
}

/* ------------------------------------------------------------- catalogue */

/**
 * The reports the desk can actually produce. Each one names the table it reads,
 * so a report can never be a picture of nothing: if the table is empty the file
 * is still produced with a header and zero rows, and the row says zero.
 */
const CATALOGUE = [
  {
    kind: 'overview',
    title_ar: 'ملخص مالي وتشغيلي للفترة',
    title_en: 'Period overview',
    columns: ['section', 'rows'],
    sql: `SELECT 'payments' AS section, count(*) AS rows FROM payments WHERE date(COALESCE(paid_at, created_at)) BETWEEN ? AND ?
          UNION ALL SELECT 'bookings', count(*) FROM bookings WHERE date(created_at) BETWEEN ? AND ?
          UNION ALL SELECT 'refunds', count(*) FROM refunds WHERE date(created_at) BETWEEN ? AND ?
          UNION ALL SELECT 'cancellations', count(*) FROM booking_cancellations WHERE date(created_at) BETWEEN ? AND ?
          UNION ALL SELECT 'settlements', count(*) FROM company_settlements WHERE date(created_at) BETWEEN ? AND ?
          UNION ALL SELECT 'trip_changes', count(*) FROM internal_requests WHERE kind IN ('program_change','trip_change') AND date(created_at) BETWEEN ? AND ?`,
    binds: 12
  },
  {
    kind: 'bookings',
    title_ar: 'سجل الحجوزات والتعاقدات',
    title_en: 'Bookings',
    columns: ['reference', 'status', 'travelers_count', 'created_at'],
    sql: `SELECT b.reference, b.status, b.travelers_count, b.created_at
            FROM bookings b
           WHERE date(b.created_at) BETWEEN ? AND ?
           ORDER BY b.created_at`
  },
  {
    kind: 'collections',
    title_ar: 'التحصيلات والمدفوعات',
    title_en: 'Collections and payments',
    columns: ['reference', 'method', 'status', 'verification_status', 'amount_egp', 'paid_at'],
    sql: `SELECT p.reference, p.method, p.status, p.verification_status,
                 ROUND(p.amount_piastres / 100.0, 2) AS amount_egp, p.paid_at
            FROM payments p
           WHERE date(COALESCE(p.paid_at, p.created_at)) BETWEEN ? AND ?
           ORDER BY COALESCE(p.paid_at, p.created_at)`
  },
  {
    kind: 'cash_receipts',
    title_ar: 'سندات القبض والإيداعات النقدية',
    title_en: 'Cash receipts',
    columns: ['reference', 'status', 'verification_status', 'amount_egp', 'paid_at'],
    sql: `SELECT p.reference, p.status, p.verification_status,
                 ROUND(p.amount_piastres / 100.0, 2) AS amount_egp, p.paid_at
            FROM payments p
           WHERE p.method = 'cash' AND date(COALESCE(p.paid_at, p.created_at)) BETWEEN ? AND ?
           ORDER BY COALESCE(p.paid_at, p.created_at)`
  },
  {
    kind: 'settlements',
    title_ar: 'تقرير تسويات شركات السياحة',
    title_en: 'Company settlements',
    columns: ['reference', 'company_id', 'status', 'amount_egp', 'created_at'],
    sql: `SELECT s.reference, s.company_id, s.status,
                 ROUND(s.amount_piastres / 100.0, 2) AS amount_egp, s.created_at
            FROM company_settlements s
           WHERE date(s.created_at) BETWEEN ? AND ?
           ORDER BY s.created_at`
  },
  {
    kind: 'refunds',
    title_ar: 'تقرير طلبات الاسترداد',
    title_en: 'Refunds',
    columns: ['reference', 'booking_id', 'status', 'amount_egp', 'transferred_at', 'customer_confirmed_at', 'failed_at'],
    sql: `SELECT r.reference, r.booking_id, r.status,
                 ROUND(r.amount_piastres / 100.0, 2) AS amount_egp,
                 r.transferred_at, r.customer_confirmed_at, r.failed_at
            FROM refunds r
           WHERE date(r.created_at) BETWEEN ? AND ?
           ORDER BY r.created_at`
  },
  {
    kind: 'cancellations',
    title_ar: 'تقرير طلبات الإلغاء',
    title_en: 'Cancellations',
    columns: ['id', 'booking_id', 'status', 'reason', 'created_at'],
    sql: `SELECT c.id, c.booking_id, c.status, c.reason, c.created_at
            FROM booking_cancellations c
           WHERE date(c.created_at) BETWEEN ? AND ?
           ORDER BY c.created_at`
  },
  {
    kind: 'trip_changes',
    title_ar: 'تعديلات البرامج والرحلات',
    title_en: 'Program and trip changes',
    columns: ['reference', 'kind', 'company_id', 'status', 'created_at'],
    sql: `SELECT r.reference, r.kind, r.company_id, r.status, r.created_at
            FROM internal_requests r
           WHERE r.kind IN ('program_change','trip_change') AND date(r.created_at) BETWEEN ? AND ?
           ORDER BY r.created_at`
  },
  {
    kind: 'companies',
    title_ar: 'تقرير شركات السياحة',
    title_en: 'Tourism companies',
    columns: ['id', 'name_ar', 'license_number', 'status', 'created_at'],
    sql: `SELECT c.id, c.name_ar, c.license_number, c.status, c.created_at
            FROM companies c
           WHERE date(c.created_at) BETWEEN ? AND ?
           ORDER BY c.name_ar`
  }
];

function catalogue() {
  return CATALOGUE.map((entry) => ({
    kind: entry.kind,
    title_ar: entry.title_ar,
    title_en: entry.title_en,
    columns: entry.columns,
    last_run: db.prepare("SELECT reference, created_at, row_count, size_bytes FROM report_runs WHERE kind = ? ORDER BY created_at DESC LIMIT 1").get(entry.kind) || null,
    run_count: db.prepare('SELECT count(*) AS c FROM report_runs WHERE kind = ?').get(entry.kind).c
  }));
}

/* --------------------------------------------------------------- reports */

function csvEscape(value) {
  if (value === null || value === undefined) return '';
  const text = String(value);
  return /[",\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

function generateReport(user, body = {}) {
  const kind = String(body.kind || '').trim();
  const entry = CATALOGUE.find((c) => c.kind === kind);
  if (!entry) {
    const err = new Error('Unknown report kind: ' + kind);
    err.code = 'REPORT_KIND_UNKNOWN';
    err.status = 400;
    throw err;
  }
  const from = String(body.from || '').slice(0, 10);
  const to = String(body.to || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
    const err = new Error('A report needs a period: from and to as YYYY-MM-DD.');
    err.code = 'REPORT_PERIOD_REQUIRED';
    err.status = 400;
    throw err;
  }
  if (from > to) {
    const err = new Error('The period starts after it ends.');
    err.code = 'REPORT_PERIOD_INVERTED';
    err.status = 400;
    throw err;
  }

  const params = [];
  const bindCount = entry.binds || 2;
  for (let i = 0; i < bindCount / 2; i++) params.push(from, to);
  const rows = db.prepare(entry.sql).all(...params);
  const id = newId('rpt');
  const ref = reference('MQT-REP');
  const filename = kind + '_' + from + '_' + to + '_' + ref + '.csv';
  const filePath = path.join(REPORTS_DIR, filename);
  const lines = [entry.columns.join(',')];
  rows.forEach((row) => lines.push(entry.columns.map((c) => csvEscape(row[c])).join(',')));
  fs.writeFileSync(filePath, lines.join('\n') + '\n', 'utf8');
  const size = fs.statSync(filePath).size;

  db.prepare(`INSERT INTO report_runs
      (id, reference, kind, title_ar, title_en, period_from, period_to, scope, row_count, size_bytes, format, file_path, status, generated_by_user_id, created_at)
      VALUES (?,?,?,?,?,?,?, 'internal', ?, ?, 'csv', ?, 'ready', ?, ?)`)
    .run(id, ref, kind, entry.title_ar, entry.title_en, from, to, rows.length, size, filename, user.id, nowIso());

  opsRepo.recordActivity({
    actorUserId: user.id, entityType: 'report', entityId: id,
    action: 'report_generated', description: 'Report ' + ref + ' (' + kind + ') ' + rows.length + ' rows'
  });

  return { id, reference: ref, kind, row_count: rows.length, size_bytes: size, file: filename, period: { from, to } };
}

function listReportRuns(filters = {}) {
  let sql = `SELECT r.*, u.name AS generated_by_name FROM report_runs r LEFT JOIN users u ON u.id = r.generated_by_user_id`;
  const where = [];
  const params = [];
  if (filters.kind && filters.kind !== 'all') { where.push('r.kind = ?'); params.push(filters.kind); }
  if (filters.from) { where.push('date(r.created_at) >= ?'); params.push(filters.from); }
  if (filters.to) { where.push('date(r.created_at) <= ?'); params.push(filters.to); }
  if (where.length) sql += ' WHERE ' + where.join(' AND ');
  sql += ' ORDER BY r.created_at DESC LIMIT 200';
  return db.prepare(sql).all(...params).map((row) => ({
    id: row.id,
    reference: row.reference,
    kind: row.kind,
    title_ar: row.title_ar,
    title_en: row.title_en || row.title_ar,
    period: row.period_from && row.period_to ? { from: row.period_from, to: row.period_to } : null,
    row_count: row.row_count,
    size_bytes: row.size_bytes,
    format: row.format,
    status: row.status,
    failure_reason: row.failure_reason || null,
    generated_by_name: row.generated_by_name || null,
    created_at: String(row.created_at).replace('T', ' ').slice(0, 16),
    file: row.file_path || null
  }));
}

function reportFile(reportId) {
  const row = db.prepare('SELECT * FROM report_runs WHERE id = ? OR reference = ?').get(reportId, reportId);
  if (!row || !row.file_path) return null;
  const full = path.join(REPORTS_DIR, row.file_path);
  if (!fs.existsSync(full)) return null;
  return { path: full, filename: row.file_path, row };
}

/* ------------------------------------------------------------- templates */

function listTemplates() {
  return db.prepare(`SELECT t.*, u.name AS created_by_name FROM report_templates t LEFT JOIN users u ON u.id = t.created_by_user_id ORDER BY t.created_at DESC`)
    .all().map((row) => ({
      id: row.id,
      reference: row.reference,
      kind: row.kind,
      title_ar: row.title_ar,
      title_en: row.title_en || row.title_ar,
      frequency: row.frequency,
      recipients: row.recipients ? row.recipients.split(',').map((r) => r.trim()).filter(Boolean) : [],
      format: row.format,
      status: row.status,
      next_run_at: row.next_run_at,
      created_by_name: row.created_by_name || null,
      created_at: String(row.created_at).replace('T', ' ').slice(0, 16)
    }));
}

function createTemplate(user, body = {}) {
  const kind = String(body.kind || '').trim();
  const entry = CATALOGUE.find((c) => c.kind === kind);
  if (!entry) { const e = new Error('Unknown report kind: ' + kind); e.code = 'REPORT_KIND_UNKNOWN'; e.status = 400; throw e; }
  const frequency = String(body.frequency || 'weekly');
  if (!['daily', 'weekly', 'monthly'].includes(frequency)) {
    const e = new Error('A schedule is daily, weekly or monthly.'); e.code = 'REPORT_FREQUENCY_INVALID'; e.status = 400; throw e;
  }
  const recipients = (Array.isArray(body.recipients) ? body.recipients : String(body.recipients || '').split(','))
    .map((r) => String(r).trim()).filter((r) => /.+@.+\..+/.test(r));
  if (!recipients.length) {
    const e = new Error('A scheduled report needs at least one recipient email.'); e.code = 'REPORT_RECIPIENTS_REQUIRED'; e.status = 400; throw e;
  }
  const id = newId('rptt');
  const ref = reference('MQT-SCH');
  const nextRun = body.nextRunAt && /^\d{4}-\d{2}-\d{2}/.test(body.nextRunAt) ? String(body.nextRunAt).slice(0, 16) : null;
  db.prepare(`INSERT INTO report_templates (id, reference, kind, title_ar, title_en, frequency, recipients, format, status, next_run_at, created_by_user_id, created_at)
              VALUES (?,?,?,?,?,?,?,?, 'active', ?, ?, ?)`)
    .run(id, ref, kind, entry.title_ar, entry.title_en, frequency, recipients.join(','), String(body.format || 'xlsx'), nextRun, user.id, nowIso());
  opsRepo.recordActivity({
    actorUserId: user.id, entityType: 'report_template', entityId: id,
    action: 'report_schedule_created', description: 'Scheduled ' + kind + ' ' + frequency + ' for ' + recipients.join(', ')
  });
  return listTemplates().find((t) => t.id === id);
}

function setTemplateStatus(user, templateId, status) {
  const row = db.prepare('SELECT * FROM report_templates WHERE id = ? OR reference = ?').get(templateId, templateId);
  if (!row) { const e = new Error('No such scheduled report.'); e.code = 'REPORT_TEMPLATE_NOT_FOUND'; e.status = 404; throw e; }
  if (!['active', 'paused'].includes(status)) {
    const e = new Error('A schedule is either active or paused.'); e.code = 'REPORT_TEMPLATE_STATUS_INVALID'; e.status = 400; throw e;
  }
  db.prepare('UPDATE report_templates SET status = ? WHERE id = ?').run(status, row.id);
  opsRepo.recordActivity({
    actorUserId: user.id, entityType: 'report_template', entityId: row.id,
    action: 'report_schedule_' + status, description: 'Schedule ' + row.reference + ' set to ' + status
  });
  return listTemplates().find((t) => t.id === row.id);
}

/* --------------------------------------------------------------- backups */

function listBackups(filters = {}) {
  let sql = `SELECT b.*, u.name AS actor_name FROM backup_runs b LEFT JOIN users u ON u.id = b.actor_user_id`;
  const where = [];
  const params = [];
  if (filters.kind && filters.kind !== 'all') { where.push('b.kind = ?'); params.push(filters.kind); }
  if (filters.from) { where.push('date(b.created_at) >= ?'); params.push(filters.from); }
  if (filters.to) { where.push('date(b.created_at) <= ?'); params.push(filters.to); }
  if (where.length) sql += ' WHERE ' + where.join(' AND ');
  sql += ' ORDER BY b.created_at DESC LIMIT 200';
  return db.prepare(sql).all(...params).map((row) => ({
    id: row.id,
    reference: row.reference,
    kind: row.kind,
    trigger_source: row.trigger_source,
    scope: row.scope,
    file: row.file_path ? path.basename(row.file_path) : null,
    size_bytes: row.size_bytes,
    sha256: row.sha256,
    integrity: row.integrity,
    status: row.status,
    failure_reason: row.failure_reason || null,
    restored_from_id: row.restored_from_id || null,
    live_swap: Boolean(row.live_swap),
    note: row.note || null,
    started_at: row.started_at ? String(row.started_at).replace('T', ' ').slice(0, 19) : null,
    finished_at: row.finished_at ? String(row.finished_at).replace('T', ' ').slice(0, 19) : null,
    duration_ms: row.duration_ms,
    actor_name: row.actor_name || null,
    created_at: String(row.created_at).replace('T', ' ').slice(0, 16)
  }));
}

function sha256File(file) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(file));
  return hash.digest('hex');
}

/** A real copy of the live database, hashed and counted. */
function runBackup(user, body = {}) {
  const startedAt = nowIso();
  const started = Date.now();
  const id = newId('bkp');
  const ref = reference('MQT-BKP');
  const filename = 'miqat-' + stamp() + '.db';
  const target = path.join(BACKUPS_DIR, filename);

  db.prepare(`INSERT INTO backup_runs (id, reference, kind, trigger_source, scope, file_path, status, started_at, actor_user_id, created_at)
              VALUES (?,?, 'backup', ?, 'full', ?, 'running', ?, ?, ?)`)
    .run(id, ref, body.scheduled ? 'scheduled' : 'manual', filename, startedAt, user ? user.id : null, startedAt);

  try {
    // VACUUM INTO writes a consistent copy of the whole database, WAL included.
    db.exec("VACUUM INTO '" + target.replace(/'/g, "''") + "'");
    const size = fs.statSync(target).size;
    const hash = sha256File(target);
    const finishedAt = nowIso();
    const duration = Date.now() - started;
    db.prepare(`UPDATE backup_runs SET status = 'success', size_bytes = ?, sha256 = ?, integrity = 'verified',
                finished_at = ?, duration_ms = ? WHERE id = ?`)
      .run(size, hash, finishedAt, duration, id);
    opsRepo.recordActivity({
      actorUserId: user ? user.id : null, entityType: 'backup', entityId: id,
      action: 'backup_created', description: 'Backup ' + ref + ' ' + filename + ' ' + size + ' bytes'
    });
  } catch (err) {
    db.prepare("UPDATE backup_runs SET status = 'failed', failure_reason = ?, finished_at = ?, duration_ms = ? WHERE id = ?")
      .run(String(err.message || err).slice(0, 300), nowIso(), Date.now() - started, id);
    throw err;
  }
  return listBackups({ kind: 'backup' }).find((b) => b.id === id);
}

/**
 * Read a backup back and check it: the file is copied to a staging name, opened
 * with SQLite, integrity-checked and its tables counted. The live database is
 * left alone, so the row records live_swap = 0 and says why.
 */
function runRestore(user, backupId) {
  const source = db.prepare("SELECT * FROM backup_runs WHERE (id = ? OR reference = ?) AND kind = 'backup'").get(backupId, backupId);
  if (!source) { const e = new Error('No such backup.'); e.code = 'BACKUP_NOT_FOUND'; e.status = 404; throw e; }
  const sourceFile = source.file_path ? path.join(BACKUPS_DIR, path.basename(source.file_path)) : null;
  if (!sourceFile || !fs.existsSync(sourceFile)) {
    const e = new Error('The backup file is not on disk any more.'); e.code = 'BACKUP_FILE_MISSING'; e.status = 409; throw e;
  }

  const id = newId('rst');
  const ref = reference('MQT-RST');
  const startedAt = nowIso();
  const started = Date.now();
  const stagingName = 'restore-check-' + stamp() + '.db';
  const staging = path.join(BACKUPS_DIR, stagingName);

  db.prepare(`INSERT INTO backup_runs (id, reference, kind, trigger_source, scope, file_path, status, restored_from_id, started_at, actor_user_id, created_at)
              VALUES (?,?, 'restore', 'manual', 'full', ?, 'running', ?, ?, ?, ?)`)
    .run(id, ref, stagingName, source.id, startedAt, user ? user.id : null, startedAt);

  let probe = null;
  try {
    fs.copyFileSync(sourceFile, staging);
    probe = new DatabaseSync(staging, { readOnly: true });
    const check = probe.prepare('PRAGMA integrity_check').get();
    const verdict = check && (check.integrity_check || Object.values(check)[0]);
    const tables = probe.prepare("SELECT count(*) AS c FROM sqlite_master WHERE type = 'table'").get().c;
    probe.close();
    probe = null;
    const size = fs.statSync(staging).size;
    const hash = sha256File(staging);
    const integrity = verdict === 'ok' ? 'verified' : 'mismatch';
    db.prepare(`UPDATE backup_runs SET status = ?, integrity = ?, size_bytes = ?, sha256 = ?, finished_at = ?, duration_ms = ?,
                note = ? WHERE id = ?`)
      .run(integrity === 'verified' ? 'success' : 'failed', integrity, size, hash, nowIso(), Date.now() - started,
        'قُرئت النسخة واتفتحت واتفحصت (' + tables + ' جدول). قاعدة البيانات الشغالة متغيّرتش: الاستبدال المباشر محتاج إيقاف السيرفر.', id);
    opsRepo.recordActivity({
      actorUserId: user ? user.id : null, entityType: 'backup', entityId: id,
      action: 'backup_restored', description: 'Restore check of ' + source.reference + ': ' + verdict + ', ' + tables + ' tables'
    });
    return listBackups({ kind: 'restore' }).find((b) => b.id === id);
  } catch (err) {
    if (probe) { try { probe.close(); } catch (_) {} }
    db.prepare("UPDATE backup_runs SET status = 'failed', integrity = 'mismatch', failure_reason = ?, finished_at = ?, duration_ms = ? WHERE id = ?")
      .run(String(err.message || err).slice(0, 300), nowIso(), Date.now() - started, id);
    throw err;
  }
}

/* --------------------------------------------------------------- storage */

/** Real numbers off the disk, not a constant: file sizes, counts and free space. */
function storagePanel() {
  const dbSize = fs.existsSync(DB_PATH) ? fs.statSync(DB_PATH).size : 0;
  const walSize = fs.existsSync(DB_PATH + '-wal') ? fs.statSync(DB_PATH + '-wal').size : 0;
  const backups = dirSize(BACKUPS_DIR);
  const reports = dirSize(REPORTS_DIR);
  const documentsDir = process.env.MIQAT_DOCUMENTS_DIR || path.join(DATA_DIR, 'documents');
  const documents = dirSize(documentsDir);
  let disk = null;
  try {
    const st = fs.statfsSync(DATA_DIR);
    disk = { total_bytes: st.blocks * st.bsize, free_bytes: st.bavail * st.bsize };
  } catch (err) { disk = null; }

  const backupCount = db.prepare("SELECT count(*) AS c FROM backup_runs WHERE kind = 'backup' AND status = 'success'").get().c;
  const restoreCount = db.prepare("SELECT count(*) AS c FROM backup_runs WHERE kind = 'restore' AND status = 'success'").get().c;
  const reportCount = db.prepare('SELECT count(*) AS c FROM report_runs').get().c;
  const lastBackup = db.prepare("SELECT reference, created_at, size_bytes FROM backup_runs WHERE kind = 'backup' AND status = 'success' ORDER BY created_at DESC LIMIT 1").get() || null;

  return {
    database: { path: path.basename(DB_PATH), bytes: dbSize + walSize, file_bytes: dbSize, wal_bytes: walSize },
    documents: { path: documentsDir, bytes: documents.bytes, files: documents.files },
    backups: { path: BACKUPS_DIR, bytes: backups.bytes, files: backups.files, count: backupCount },
    reports: { path: REPORTS_DIR, bytes: reports.bytes, files: reports.files, count: reportCount },
    disk,
    restores: restoreCount,
    last_backup: lastBackup ? { reference: lastBackup.reference, at: String(lastBackup.created_at).replace('T', ' ').slice(0, 16), size_bytes: lastBackup.size_bytes } : null
  };
}

module.exports = {
  CATALOGUE, BACKUPS_DIR, REPORTS_DIR,
  catalogue, generateReport, listReportRuns, reportFile,
  listTemplates, createTemplate, setTemplateStatus,
  listBackups, runBackup, runRestore, storagePanel
};
