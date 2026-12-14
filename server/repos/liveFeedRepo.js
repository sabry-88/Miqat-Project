/**
 * LIVE FEED REPOSITORY - the four admin cards that used to be prototype lists
 * on pages where the database already holds the same thing:
 *
 *   - the money notices the admin portal actually received  (notifications)
 *   - the append-only trail of money and approval actions    (audit_log)
 *   - the agreement history of every company contract        (agreement_history)
 *   - the weekly working hours the desk runs on              (working_hours)
 *
 * Each function returns the same envelope - columns, rows, source, total - so
 * one renderer on the page can draw any of them, and the suite can assert that
 * what the card shows is what the table holds.
 *
 * Read-only. Nothing here writes, and nothing here invents a row: a table with
 * no rows comes back empty, and the card says so in words instead of showing a
 * zero as if it were a number.
 */
const { db } = require('../database');

// The notice categories that carry money. The admin portal also receives
// badges, engagement and follow-up notices; those are not this card.
const MONEY_NOTICE_CATEGORIES = [
  'payment', 'payment_rejected', 'payment_verified',
  'refund', 'refund_approved', 'refund_executed',
  'settlement', 'settlement_ready', 'settlement_executed',
  'instalment', 'instalment_due', 'instalment_paid',
  'contract', 'contract_signed',
  'booking_ready_to_close'
];

// The audit actions that belong to the money and approval trail. Login and
// provisioning rows are the users area's business, not this one.
const MONEY_AUDIT_PATTERNS = [
  'payment%', 'refund%', 'settlement%', 'expense%', 'payroll%',
  'commission%', 'ledger%', 'instalment%', 'reconciliation%',
  'contract%', 'booking.complete%', 'booking.cancel%',
  'company_commission%', 'accounts_verification%'
];

const AR_WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const EN_WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const NOTICE_LABELS = {
  payment: ['دفعة', 'payment'],
  payment_rejected: ['دفعة مرفوضة', 'rejected payment'],
  payment_verified: ['دفعة متحققة', 'verified payment'],
  refund: ['مرتجع', 'refund'],
  refund_approved: ['مرتجع معتمد', 'approved refund'],
  refund_executed: ['مرتجع منفذ', 'executed refund'],
  settlement: ['تسوية', 'settlement'],
  settlement_ready: ['تسوية جاهزة', 'settlement ready'],
  settlement_executed: ['تسوية منفذة', 'executed settlement'],
  instalment: ['قسط', 'instalment'],
  instalment_due: ['قسط مستحق', 'instalment due'],
  instalment_paid: ['قسط مسدد', 'instalment paid'],
  contract: ['عقد', 'contract'],
  contract_signed: ['عقد موقع', 'signed contract'],
  booking_ready_to_close: ['حجز جاهز للإقفال', 'booking ready to close']
};

const AUDIT_LABELS = {
  'payment.verify': ['اعتماد دفعة', 'payment verified'],
  'payment.reject': ['رفض دفعة', 'payment rejected'],
  'payment.confirm': ['تأكيد دفعة', 'payment confirmed'],
  'refund.request': ['طلب مرتجع', 'refund requested'],
  'refund.approve': ['اعتماد مرتجع', 'refund approved'],
  'refund.execute': ['تنفيذ مرتجع', 'refund executed'],
  'settlement.prepare': ['تحضير تسوية', 'settlement prepared'],
  'settlement.approve': ['اعتماد تسوية', 'settlement approved'],
  'settlement.execute': ['تنفيذ تسوية', 'settlement executed'],
  'booking.complete': ['إقفال حجز', 'booking closed']
};

// Basis points in, percent out: 500 bp reads as 5%.
function percentOf(bp) {
  if (bp == null) return null;
  return Math.round(Number(bp)) / 100 + '%';
}

function rateChange(before, after) {
  const a = percentOf(before);
  const b = percentOf(after);
  if (!a) return b;
  if (!b) return a;
  return a + ' ← ' + b;
}

function clampLimit(limit, fallback = 25, max = 100) {
  const n = Number(limit);
  if (!Number.isInteger(n) || n <= 0) return fallback;
  return Math.min(n, max);
}

function envelope(columns, rows, source, total) {
  return { columns, rows, source, total };
}

/** The money notices the admin portal received, newest first. */
function adminMoneyNotices(limit, viewerUserId) {
  const take = clampLimit(limit);
  const marks = MONEY_NOTICE_CATEGORIES.map(() => '?').join(', ');
  const where = `n.portal = 'admin' AND n.category IN (${marks})`;
  const total = db.prepare(`SELECT COUNT(*) AS n FROM notifications n WHERE ${where}`).get(...MONEY_NOTICE_CATEGORIES).n;
  const rows = db.prepare(`
    SELECT n.id, n.category, n.title_ar, n.title_en, n.body_ar, n.body_en,
           n.priority, n.is_read, n.action_url, n.entity_type, n.entity_id, n.created_at,
           n.recipient_user_id
    FROM notifications n
    WHERE ${where}
    ORDER BY n.created_at DESC
    LIMIT ?
  `).all(...MONEY_NOTICE_CATEGORIES, take).map((r) => {
    const label = NOTICE_LABELS[r.category] || [r.category, r.category];
    // The id and the ownership flag are what let the page offer a mark-read
    // button only on a row the read route will accept.
    const mine = Boolean(viewerUserId) && r.recipient_user_id === viewerUserId;
    return {
      id: r.id,
      mine,
      can_mark_read: mine && !r.is_read,
      at: r.created_at,
      category: label[0],
      category_en: label[1],
      title: r.title_ar,
      title_en: r.title_en,
      detail: r.body_ar,
      detail_en: r.body_en,
      priority: r.priority,
      is_read: r.is_read,
      href: r.action_url,
      entity: r.entity_type,
      entity_id: r.entity_id
    };
  });
  return envelope([
    { key: 'at', ar: 'الوقت', en: 'When', kind: 'time' },
    { key: 'category', ar: 'النوع', en: 'Kind', kind: 'text' },
    { key: 'title', ar: 'التنبيه', en: 'Notice', kind: 'text' },
    { key: 'detail', ar: 'التفاصيل', en: 'Detail', kind: 'text' }
  ], rows, 'notifications', total);
}

/** The append-only audit trail, cut down to money and approval actions. */
function moneyAuditTrail(limit) {
  const take = clampLimit(limit);
  const where = '(' + MONEY_AUDIT_PATTERNS.map(() => 'a.action LIKE ?').join(' OR ') + ')';
  const total = db.prepare(`SELECT COUNT(*) AS n FROM audit_log a WHERE ${where}`).get(...MONEY_AUDIT_PATTERNS).n;
  const rows = db.prepare(`
    SELECT a.id, a.action, a.entity_type, a.entity_id, a.reason, a.actor_role, a.created_at,
           u.name AS actor_name, u.name_en AS actor_name_en
    FROM audit_log a
    LEFT JOIN users u ON u.id = a.actor_user_id
    WHERE ${where}
    ORDER BY a.created_at DESC
    LIMIT ?
  `).all(...MONEY_AUDIT_PATTERNS, take).map((r) => {
    const label = AUDIT_LABELS[r.action];
    return {
      at: r.created_at,
      action: r.action,
      action_ar: label ? label[0] : r.action,
      action_en: label ? label[1] : r.action,
      entity: r.entity_type,
      entity_id: r.entity_id,
      actor: r.actor_name || r.actor_role || null,
      actor_en: r.actor_name_en || r.actor_role || null,
      reason: r.reason
    };
  });
  return envelope([
    { key: 'at', ar: 'الوقت', en: 'When', kind: 'time' },
    { key: 'action_ar', ar: 'العملية', en: 'Action', kind: 'text' },
    { key: 'entity', ar: 'الكيان', en: 'Entity', kind: 'text' },
    { key: 'actor', ar: 'المنفذ', en: 'Actor', kind: 'text' },
    { key: 'reason', ar: 'السبب', en: 'Reason', kind: 'text' }
  ], rows, 'audit_log', total);
}

/** Every recorded change to a company agreement, with the rate before and after. */
function agreementHistory(limit) {
  const take = clampLimit(limit);
  const total = db.prepare('SELECT COUNT(*) AS n FROM agreement_history').get().n;
  const rows = db.prepare(`
    SELECT h.id, h.action, h.from_status, h.to_status, h.old_rate_bp, h.new_rate_bp,
           h.note, h.created_at,
           a.contract_number, a.scope, a.title AS agreement_title, a.status AS agreement_status,
           c.name_ar AS company_ar, c.name_en AS company_en,
           u.name AS actor_name, u.name_en AS actor_name_en
    FROM agreement_history h
    LEFT JOIN agreements a ON a.id = h.agreement_id
    LEFT JOIN companies c ON c.id = a.company_id
    LEFT JOIN users u ON u.id = h.actor_user_id
    ORDER BY h.created_at DESC
    LIMIT ?
  `).all(take).map((r) => ({
    at: r.created_at,
    action: r.action,
    action_ar: {
      created: 'إنشاء', activated: 'تنشيط', rate_changed: 'تغيير نسبة',
      terminated: 'إنهاء', expired: 'انتهاء'
    }[r.action] || r.action,
    company: r.company_ar || r.company_en || null,
    contract_number: r.contract_number || r.agreement_title || null,
    from_status: r.from_status,
    to_status: r.to_status,
    old_rate_bp: r.old_rate_bp,
    new_rate_bp: r.new_rate_bp,
    rate_change: rateChange(r.old_rate_bp, r.new_rate_bp),
    note: r.note,
    actor: r.actor_name || r.actor_name_en || null
  }));
  return envelope([
    { key: 'at', ar: 'الوقت', en: 'When', kind: 'time' },
    { key: 'action_ar', ar: 'الإجراء', en: 'Action', kind: 'text' },
    { key: 'company', ar: 'الشركة', en: 'Company', kind: 'text' },
    { key: 'contract_number', ar: 'العقد', en: 'Contract', kind: 'text' },
    { key: 'rate_change', ar: 'النسبة', en: 'Rate', kind: 'text' }
  ], rows, 'agreement_history', total);
}

/** The weekly working hours the office runs on, Sunday first. */
function workingHours() {
  const rows = db.prepare(`
    SELECT day_of_week, is_working_day, open_time, close_time
    FROM working_hours
    ORDER BY day_of_week
  `).all().map((r) => ({
    day: AR_WEEKDAYS[r.day_of_week] || String(r.day_of_week),
    day_en: EN_WEEKDAYS[r.day_of_week] || String(r.day_of_week),
    is_working_day: r.is_working_day,
    open_time: r.open_time,
    close_time: r.close_time,
    hours: hoursBetween(r.open_time, r.close_time)
  }));
  return envelope([
    { key: 'day', ar: 'اليوم', en: 'Day', kind: 'text' },
    { key: 'is_working_day', ar: 'يوم عمل', en: 'Working day', kind: 'bool' },
    { key: 'open_time', ar: 'من', en: 'From', kind: 'text' },
    { key: 'close_time', ar: 'إلى', en: 'To', kind: 'text' },
    { key: 'hours', ar: 'الساعات', en: 'Hours', kind: 'number' }
  ], rows, 'working_hours', rows.length);
}

/** The approval decisions on refunds, expenses, settlements and corrections. */
const APPROVAL_TYPE_LABELS = {
  refund: ['مرتجع', 'refund'], expense: ['مصروف', 'expense'], settlement: ['تسوية', 'settlement'],
  financial_correction: ['تصحيح مالي', 'financial correction'],
  account_creation: ['إنشاء حساب', 'account creation'],
  permission_change: ['تغيير صلاحية', 'permission change']
};
const APPROVAL_STATUS_LABELS = { pending: ['معلق', 'pending'], approved: ['معتمد', 'approved'], rejected: ['مرفوض', 'rejected'] };

function approvalLog(limit) {
  const take = clampLimit(limit);
  const total = db.prepare('SELECT COUNT(*) AS n FROM approvals').get().n;
  const rows = db.prepare(`
    SELECT a.id, a.target_type, a.target_id, a.status, a.note, a.decided_at, a.created_at,
           rq.name AS requester, rq.name_en AS requester_en,
           ap.name AS approver, ap.name_en AS approver_en
    FROM approvals a
    LEFT JOIN users rq ON rq.id = a.requested_by_user_id
    LEFT JOIN users ap ON ap.id = a.approved_by_user_id
    ORDER BY a.created_at DESC
    LIMIT ?
  `).all(take).map((r) => ({
    at: r.created_at,
    target_type: (APPROVAL_TYPE_LABELS[r.target_type] || [r.target_type, r.target_type])[0],
    target_type_en: (APPROVAL_TYPE_LABELS[r.target_type] || [r.target_type, r.target_type])[1],
    target_id: r.target_id,
    status: (APPROVAL_STATUS_LABELS[r.status] || [r.status, r.status])[0],
    status_en: (APPROVAL_STATUS_LABELS[r.status] || [r.status, r.status])[1],
    requester: r.requester || r.requester_en || null,
    approver: r.approver || r.approver_en || null,
    decided_at: r.decided_at,
    note: r.note
  }));
  return envelope([
    { key: 'at', ar: 'الوقت', en: 'When', kind: 'time' },
    { key: 'target_type', ar: 'النوع', en: 'Kind', kind: 'text' },
    { key: 'status', ar: 'الحالة', en: 'Status', kind: 'text' },
    { key: 'requester', ar: 'مقدم الطلب', en: 'Requested by', kind: 'text' },
    { key: 'approver', ar: 'المعتمد', en: 'Decided by', kind: 'text' },
    { key: 'note', ar: 'ملاحظة', en: 'Note', kind: 'text' }
  ], rows, 'approvals', total);
}

/**
 * The bonus decisions recorded on the overtime hours of a real shift. The
 * writer is the shift close flow (shiftsRepo.recordBonus), which also writes
 * the audit row, so this card can be proven without a hand written row.
 */
function shiftBonuses(limit) {
  const take = clampLimit(limit);
  const total = db.prepare('SELECT COUNT(*) AS n FROM shift_bonuses').get().n;
  const rows = db.prepare(`
    SELECT b.id, b.overtime_seconds, b.amount_piastres, b.note, b.created_at,
           COALESCE(e.name_ar, u.name, b.employee_id) AS employee_ar,
           COALESCE(e.name_en, u.name_en) AS employee_en,
           d.name AS decided_by_ar, d.name_en AS decided_by_en
    FROM shift_bonuses b
    LEFT JOIN sales_employees e ON e.id = b.employee_id
    LEFT JOIN users u ON u.id = e.user_id
    LEFT JOIN users d ON d.id = b.decided_by_user_id
    ORDER BY b.created_at DESC
    LIMIT ?
  `).all(take).map((r) => ({
    at: r.created_at,
    employee: r.employee_ar,
    employee_en: r.employee_en,
    overtime: Math.round(Number(r.overtime_seconds || 0) / 60),
    amount: Math.round(Number(r.amount_piastres || 0)) / 100,
    decided_by: r.decided_by_ar,
    decided_by_en: r.decided_by_en,
    note: r.note
  }));
  return envelope([
    { key: 'at', ar: 'الوقت', en: 'When', kind: 'time' },
    { key: 'employee', ar: 'الموظف', en: 'Employee', kind: 'text' },
    { key: 'overtime', ar: 'وقت إضافي (دقيقة)', en: 'Overtime (min)', kind: 'number' },
    { key: 'amount', ar: 'المبلغ (جنيه)', en: 'Amount (EGP)', kind: 'number' },
    { key: 'decided_by', ar: 'اعتمده', en: 'Decided by', kind: 'text' },
    { key: 'note', ar: 'ملاحظة', en: 'Note', kind: 'text' }
  ], rows, 'shift_bonuses', total);
}

function hoursBetween(open, close) {
  const toMin = (t) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(t || ''));
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  };
  const a = toMin(open);
  const b = toMin(close);
  if (a == null || b == null || b <= a) return null;
  return Math.round(((b - a) / 60) * 100) / 100;
}

module.exports = {
  adminMoneyNotices,
  moneyAuditTrail,
  agreementHistory,
  workingHours,
  approvalLog,
  shiftBonuses,
  MONEY_NOTICE_CATEGORIES,
  MONEY_AUDIT_PATTERNS
};
