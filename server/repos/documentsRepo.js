/**
 * COMPANY DOCUMENTS
 *
 * The files the database holds for companies: licences, commercial registers,
 * contracts and the rest. The repository card on the companies page used to be
 * a prototype list, so a document that had been uploaded never appeared.
 */
const { db } = require('../database');

const KIND_AR = {
  license: 'رخصة', commercial_registry: 'سجل تجاري', passport: 'جواز سفر', visa: 'تأشيرة',
  contract: 'عقد', receipt: 'إيصال', transfer_proof: 'إثبات تحويل', expense_invoice: 'فاتورة مصروف',
  program_document: 'مستند برنامج', other: 'أخرى'
};

function listCompanyDocuments(limit = 200) {
  return db.prepare(`
    SELECT d.id, d.owner_type, d.owner_id, d.kind, d.file_path, d.mime_type, d.byte_size, d.created_at,
           COALESCE(d.review_status, 'approved') AS review_status,
           d.review_started_at,
           (SELECT u2.name FROM users u2 WHERE u2.id = d.review_started_by_user_id) AS review_started_by_name,
           d.reviewed_at, rv.name AS reviewer_name,
           c.name_ar AS company_name_ar, c.name_en AS company_name_en,
           c.license_expires_on,
           u.name AS uploader_name, u.name_en AS uploader_name_en,
           CASE WHEN d.owner_type = 'internal_request' THEN 'miqat' END AS owner_label
    FROM documents d
    LEFT JOIN companies c ON c.id = d.owner_id AND d.owner_type = 'company'
    LEFT JOIN users u ON u.id = d.uploaded_by_user_id
    LEFT JOIN users rv ON rv.id = d.reviewed_by_user_id
    WHERE d.owner_type IN ('company', 'internal_request')
    ORDER BY d.created_at DESC
    LIMIT ?
  `).all(limit);
}

function summary(rows) {
  return {
    total: rows.length,
    miqat: rows.filter((r) => r.owner_type === 'internal_request').length,
    pending: rows.filter((r) => r.review_status === 'pending').length,
    companies: new Set(rows.filter((r) => r.owner_type === 'company').map((r) => r.owner_id)).size,
    kinds: rows.reduce((acc, r) => { acc[r.kind] = (acc[r.kind] || 0) + 1; return acc; }, {})
  };
}

module.exports = { listCompanyDocuments, summary, KIND_AR };
