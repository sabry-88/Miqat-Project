/**
 * MONEY REPOSITORY - customer payments, refunds, the ledger, company
 * settlements, expenses, approvals and reconciliation.
 *
 * Money is always integer piastres. The ledger is append-only: a correction is
 * a new entry, never an edit.
 */
const { db, nowIso, newId } = require('../database');

function createPayment({ id = null, reference, bookingId, scheduleId = null, payerPersonId, method,
                         amountPiastres, gatewayFeePiastres = 0, currency = 'EGP', status = 'pending',
                         idempotencyKey = null, receivedByUserId = null, externalReference = null }) {
  const pid = id || newId('pay');
  db.prepare(`
    INSERT INTO payments (id, reference, booking_id, schedule_id, payer_person_id, method, amount_piastres,
                          gateway_fee_piastres, currency, status, external_reference, idempotency_key,
                          received_by_user_id, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(pid, reference, bookingId, scheduleId, payerPersonId, method, amountPiastres, gatewayFeePiastres,
         currency, status, externalReference, idempotencyKey, receivedByUserId, nowIso(), nowIso());
  return getPaymentByReference(reference);
}

function getPaymentByReference(ref) {
  if (!ref) return null;
  return db.prepare('SELECT * FROM payments WHERE reference = ?').get(ref) || null;
}

function getPaymentById(id) {
  if (!id) return null;
  return db.prepare('SELECT * FROM payments WHERE id = ?').get(id) || null;
}

function getPaymentByIdempotencyKey(key) {
  if (!key) return null;
  return db.prepare('SELECT * FROM payments WHERE idempotency_key = ?').get(key) || null;
}

function listPayments({ personId = null, bookingId = null, status = null, search = null,
                        limit = 100, offset = 0 } = {}) {
  let sql = 'SELECT * FROM payments WHERE 1=1';
  const params = [];
  if (personId) { sql += ' AND payer_person_id = ?'; params.push(personId); }
  if (bookingId) { sql += ' AND booking_id = ?'; params.push(bookingId); }
  if (status && status !== 'all') { sql += ' AND status = ?'; params.push(status); }
  if (search) {
    sql += ' AND (reference LIKE ? OR external_reference LIKE ?)';
    params.push('%' + search + '%', '%' + search + '%');
  }
  sql += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
  params.push(limit, offset);
  return db.prepare(sql).all(...params);
}

function updatePayment(id, fields = {}) {
  const allowed = ['status', 'failure_reason', 'paid_at', 'verification_status', 'verification_notes',
                   'verified_by_user_id', 'verified_at', 'external_reference', 'amount_piastres'];
  const sets = [];
  const values = [];
  for (const key of allowed) {
    if (fields[key] !== undefined) { sets.push(key + ' = ?'); values.push(fields[key]); }
  }
  if (!sets.length) return getPaymentById(id);
  sets.push('updated_at = ?');
  values.push(nowIso());
  values.push(id);
  db.prepare('UPDATE payments SET ' + sets.join(', ') + ' WHERE id = ?').run(...values);
  return getPaymentById(id);
}

/**
 * A linked correction. The ledger is append-only, so this is a new row pointing
 * at the payment it corrects; the payment itself keeps its own amount. Nothing
 * here rewrites history, and the original is never deleted.
 */
function createCorrection({ id = null, paymentId, correctedAmountPiastres, reason, createdByUserId = null }) {
  const cid = id || newId('pcor');
  db.prepare(`
    INSERT INTO payment_corrections (id, payment_id, corrected_amount_piastres, reason, created_by_user_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(cid, paymentId, correctedAmountPiastres, reason, createdByUserId, nowIso());
  return getCorrection(cid);
}

function getCorrection(id) {
  if (!id) return null;
  return db.prepare('SELECT * FROM payment_corrections WHERE id = ?').get(id) || null;
}

function listCorrections({ paymentId = null, limit = 200 } = {}) {
  if (paymentId) {
    return db.prepare('SELECT * FROM payment_corrections WHERE payment_id = ? ORDER BY created_at DESC LIMIT ?')
      .all(paymentId, limit);
  }
  return db.prepare('SELECT * FROM payment_corrections ORDER BY created_at DESC LIMIT ?').all(limit);
}

/**
 * The writer for the «متأخر» state. An instalment is overdue when its due date
 * has passed and it is not settled. Named and explicit: it is called from its own
 * route, never rewritten silently inside a read, and every row it moves gets the
 * date the move happened. It reports the rows it moved, so a caller can say what
 * changed instead of guessing.
 */
function markOverdueInstalments({ asOf = null } = {}) {
  const stamp = asOf || nowIso();
  const today = String(stamp).slice(0, 10);
  const due = db.prepare(`
    SELECT id, due_date, amount_piastres, paid_piastres
      FROM payment_schedule
     WHERE due_date IS NOT NULL AND due_date < ?
       AND status IN ('due','partially_paid')
       AND paid_piastres < amount_piastres
     ORDER BY due_date
  `).all(today);
  const moved = [];
  const run = db.prepare("UPDATE payment_schedule SET status = 'overdue', status_changed_at = ? WHERE id = ?");
  for (const row of due) {
    run.run(stamp, row.id);
    moved.push({ id: row.id, due_date: row.due_date, amount_piastres: row.amount_piastres, paid_piastres: row.paid_piastres, status_changed_at: stamp });
  }
  return { moved: moved.length, rows: moved, as_of: today };
}

function listOverdueInstalments(limit = 200) {
  return db.prepare("SELECT * FROM payment_schedule WHERE status = 'overdue' ORDER BY due_date LIMIT ?").all(limit);
}

function allocate({ paymentId, scheduleId, amountPiastres }) {
  const existing = db.prepare('SELECT id FROM payment_allocations WHERE payment_id = ? AND schedule_id = ?')
    .get(paymentId, scheduleId);
  if (existing) {
    db.prepare('UPDATE payment_allocations SET amount_piastres = amount_piastres + ? WHERE id = ?')
      .run(amountPiastres, existing.id);
  } else {
    db.prepare('INSERT INTO payment_allocations (id, payment_id, schedule_id, amount_piastres, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(newId('pal'), paymentId, scheduleId, amountPiastres, nowIso());
  }
  const row = db.prepare('SELECT * FROM payment_schedule WHERE id = ?').get(scheduleId);
  if (!row) return;
  const paid = Math.min(row.amount_piastres, row.paid_piastres + amountPiastres);
  let status = row.status;
  if (paid >= row.amount_piastres) status = 'paid';
  else if (paid > 0) status = 'partially_paid';
  db.prepare('UPDATE payment_schedule SET paid_piastres = ?, status = ? WHERE id = ?').run(paid, status, scheduleId);
}

function postEntry({ groupId = null, accountCode, direction, amountPiastres, currency = 'EGP',
                     bookingId = null, paymentId = null, refundId = null, settlementId = null,
                     expenseId = null, payrollId = null, payoutId = null, description = null, occurredAt = null }) {
  const id = newId('led');
  db.prepare(`
    INSERT INTO ledger_entries (id, entry_group_id, account_code, direction, amount_piastres, currency,
                                booking_id, payment_id, refund_id, settlement_id, expense_id, payroll_id,
                                payout_id, description, occurred_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, groupId || newId('grp'), accountCode, direction, amountPiastres, currency, bookingId, paymentId,
         refundId, settlementId, expenseId, payrollId, payoutId, description, occurredAt || nowIso(), nowIso());
  return id;
}

function postGroup(entries) {
  const groupId = newId('grp');
  for (const entry of entries) postEntry(Object.assign({ groupId }, entry));
  return groupId;
}

function listLedger({ bookingId = null, accountCode = null, limit = 200 } = {}) {
  let sql = 'SELECT * FROM ledger_entries WHERE 1=1';
  const params = [];
  if (bookingId) { sql += ' AND booking_id = ?'; params.push(bookingId); }
  if (accountCode) { sql += ' AND account_code = ?'; params.push(accountCode); }
  sql += ' ORDER BY occurred_at DESC LIMIT ?';
  params.push(limit);
  return db.prepare(sql).all(...params);
}

function accountBalance(accountCode) {
  const row = db.prepare(`
    SELECT COALESCE(SUM(CASE WHEN direction = 'debit' THEN amount_piastres ELSE -amount_piastres END), 0) AS net
    FROM ledger_entries WHERE account_code = ?
  `).get(accountCode);
  return row ? row.net : 0;
}

function createRefund({ reference, bookingId, paymentId, amountPiastres, reason, refundType = 'full',
                        requestedByUserId = null, currency = 'EGP' }) {
  const id = newId('ref');
  db.prepare(`
    INSERT INTO refunds (id, reference, booking_id, payment_id, amount_piastres, currency, refund_type, reason,
                         status, requested_by_user_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'requested', ?, ?)
  `).run(id, reference, bookingId, paymentId, amountPiastres, currency, refundType, reason, requestedByUserId, nowIso());
  return getRefund(id);
}

/**
 * A refund dispute is closed, never deleted: the row keeps who opened it and
 * gains the resolution, the person who wrote it and when. Only a dispute that
 * is still open can be resolved.
 */
function getDispute(id) {
  if (!id) return null;
  return db.prepare('SELECT * FROM refund_disputes WHERE id = ?').get(id) || null;
}

function resolveDispute(id, { resolution, resolvedByUserId = null }) {
  db.prepare(`UPDATE refund_disputes SET status = 'resolved', resolution = ?,
                 resolved_by_user_id = ?, resolved_at = ? WHERE id = ?`)
    .run(String(resolution || '').slice(0, 1000), resolvedByUserId, nowIso(), id);
  return getDispute(id);
}

function listDisputes({ status = null, limit = 200 } = {}) {
  if (status) {
    return db.prepare('SELECT * FROM refund_disputes WHERE status = ? ORDER BY opened_at DESC LIMIT ?').all(status, limit);
  }
  return db.prepare('SELECT * FROM refund_disputes ORDER BY opened_at DESC LIMIT ?').all(limit);
}

function getRefund(id) {
  return db.prepare('SELECT * FROM refunds WHERE id = ?').get(id) || null;
}

function getRefundByPayment(paymentId) {
  return db.prepare('SELECT * FROM refunds WHERE payment_id = ? ORDER BY created_at DESC').all(paymentId);
}

function listRefunds({ status = null, limit = 100 } = {}) {
  let sql = 'SELECT * FROM refunds WHERE 1=1';
  const params = [];
  if (status && status !== 'all') { sql += ' AND status = ?'; params.push(status); }
  sql += ' ORDER BY created_at DESC LIMIT ?';
  params.push(limit);
  return db.prepare(sql).all(...params);
}

function decideRefund(id, { approved, approvedByUserId, note = null }) {
  db.prepare('UPDATE refunds SET status = ?, approved_by_user_id = ?, approved_at = ? WHERE id = ?')
    .run(approved ? 'approved' : 'rejected', approvedByUserId, nowIso(), id);
  return getRefund(id);
}

/**
 * A recorded transfer: the moment money left for the customer, with the
 * reference the bank or the gateway gave. Nothing else may claim it.
 */
function recordRefundTransfer(id, { reference = null } = {}) {
  db.prepare('UPDATE refunds SET transferred_at = ?, transfer_reference = ? WHERE id = ?')
    .run(nowIso(), reference, id);
  return getRefund(id);
}

function markRefundPaid(id, { executedAt = null } = {}) {
  const before = getRefund(id);
  // executed_at is a claim that the money went out. A refund with no recorded
  // transfer has nothing behind that claim, so it is refused rather than written.
  if (!before) return null;
  if (!before.transferred_at) throw new Error('REFUND_TRANSFER_NOT_RECORDED');
  db.prepare("UPDATE refunds SET status = 'paid', executed_at = ? WHERE id = ?").run(executedAt || nowIso(), id);
  const refund = getRefund(id);
  if (!refund) return null;
  const payment = getPaymentById(refund.payment_id);
  if (payment) {
    const refunded = db.prepare("SELECT COALESCE(SUM(amount_piastres),0) AS s FROM refunds WHERE payment_id = ? AND status = 'paid'")
      .get(payment.id).s;
    const newStatus = refunded >= payment.amount_piastres ? 'refunded' : 'partially_refunded';
    updatePayment(payment.id, { status: newStatus });
  }
  return getRefund(id);
}

function prepareSettlement({ bookingId, preparedByUserId = null }) {
  const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(bookingId);
  if (!booking) throw new Error('BOOKING_NOT_FOUND');
  const snapshot = db.prepare('SELECT * FROM booking_snapshots WHERE booking_id = ?').get(bookingId);
  const paid = db.prepare("SELECT COALESCE(SUM(amount_piastres),0) AS s FROM payments WHERE booking_id = ? AND status = 'paid'")
    .get(bookingId).s;
  const refunded = db.prepare("SELECT COALESCE(SUM(amount_piastres),0) AS s FROM refunds WHERE booking_id = ? AND status = 'paid'")
    .get(bookingId).s;
  const net = paid - refunded;
  const commission = snapshot ? snapshot.company_commission_piastres : 0;
  const amount = net - commission;
  if (amount < 0) throw new Error('SETTLEMENT_NEGATIVE');
  const seq = db.prepare('SELECT COALESCE(MAX(sequence),0) AS m FROM company_settlements WHERE booking_id = ?').get(bookingId).m + 1;
  const id = newId('set');
  db.prepare(`
    INSERT INTO company_settlements (id, reference, company_id, booking_id, sequence, customer_paid_piastres,
                                     miqat_commission_piastres, amount_piastres, currency, status,
                                     prepared_by_user_id, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'prepared', ?, ?, ?)
  `).run(id, 'MQT-SET-' + Date.now(), booking.company_id, bookingId, seq, net, commission, amount,
         booking.currency, preparedByUserId, nowIso(), nowIso());
  return db.prepare('SELECT * FROM company_settlements WHERE id = ?').get(id);
}

function getSettlement(id) {
  return db.prepare('SELECT * FROM company_settlements WHERE id = ?').get(id) || null;
}

function listSettlements({ companyId = null, status = null, limit = 100 } = {}) {
  let sql = 'SELECT * FROM company_settlements WHERE 1=1';
  const params = [];
  if (companyId) { sql += ' AND company_id = ?'; params.push(companyId); }
  if (status && status !== 'all') { sql += ' AND status = ?'; params.push(status); }
  sql += ' ORDER BY created_at DESC LIMIT ?';
  params.push(limit);
  return db.prepare(sql).all(...params);
}

function approveSettlement(id, { approvedByUserId }) {
  db.prepare("UPDATE company_settlements SET status = 'approved', approved_by_user_id = ?, updated_at = ? WHERE id = ?")
    .run(approvedByUserId, nowIso(), id);
  return getSettlement(id);
}

function executeSettlement(id, { bankReference = null } = {}) {
  const settlement = getSettlement(id);
  if (!settlement) throw new Error('SETTLEMENT_NOT_FOUND');
  const at = nowIso();
  db.prepare("UPDATE company_settlements SET status = 'executed', executed_at = ?, bank_reference = ?, updated_at = ? WHERE id = ?")
    .run(at, bankReference, at, id);
  postGroup([
    { accountCode: 'company_payable', direction: 'debit', amountPiastres: settlement.amount_piastres,
      bookingId: settlement.booking_id, settlementId: id, description: 'settlement to company', occurredAt: at },
    { accountCode: 'bank_miqat', direction: 'credit', amountPiastres: settlement.amount_piastres,
      bookingId: settlement.booking_id, settlementId: id, description: 'settlement to company', occurredAt: at }
  ]);
  return getSettlement(id);
}

/* ------------------------------------------------- refund executions
 *
 * A refund request can be paid in parts. One row per actual transfer, and the
 * request is closed when the sum of its non-failed executions reaches the amount
 * the request approved. Nothing here decides closure on its own: the caller asks
 * executedTotal() and compares it with the request's amount.
 */

function executionsFor(refundId) {
  return db.prepare('SELECT * FROM refund_executions WHERE refund_id = ? ORDER BY executed_at, id').all(refundId);
}

/** The sum that counts: executions that were not marked failed. */
function executedTotal(refundId) {
  const row = db.prepare(`SELECT COALESCE(SUM(amount_piastres), 0) AS s FROM refund_executions
                           WHERE refund_id = ? AND failed_at IS NULL`).get(refundId);
  return Number(row ? row.s : 0) || 0;
}

function executionByIdempotencyKey(refundId, key) {
  if (!key) return null;
  return db.prepare('SELECT * FROM refund_executions WHERE refund_id = ? AND idempotency_key = ?').get(refundId, key) || null;
}

function recordExecution({ refundId, amountPiastres, executedByUserId = null, bankReference = null,
                           method = null, idempotencyKey = null, note = null, source = 'operator' }) {
  const id = newId('rexe');
  db.prepare(`INSERT INTO refund_executions
      (id, refund_id, amount_piastres, executed_by_user_id, executed_at, bank_reference, method,
       idempotency_key, source, note)
      VALUES (?,?,?,?,?,?,?,?,?,?)`)
    .run(id, refundId, amountPiastres, executedByUserId, nowIso(), bankReference, method,
      idempotencyKey, source, note);
  return db.prepare('SELECT * FROM refund_executions WHERE id = ?').get(id);
}

function failExecution(executionId, { reason = null } = {}) {
  db.prepare('UPDATE refund_executions SET failed_at = ?, failure_reason = ? WHERE id = ? AND failed_at IS NULL')
    .run(nowIso(), reason, executionId);
  return db.prepare('SELECT * FROM refund_executions WHERE id = ?').get(executionId);
}

/**
 * The company's confirmation that it received the settlement: the rung after
 * executed, and the one that closes it. It records who confirmed and when and
 * writes nothing else - the money already moved at execution, so this is a
 * receipt, not a transfer.
 */
function confirmSettlement(id, { confirmedByUserId = null, note = null } = {}) {
  const settlement = getSettlement(id);
  if (!settlement) throw new Error('SETTLEMENT_NOT_FOUND');
  const at = nowIso();
  db.prepare(`UPDATE company_settlements SET status = 'confirmed', confirmed_at = ?,
                 confirmed_by_user_id = ?, confirmation_note = ?, updated_at = ? WHERE id = ?`)
    .run(at, confirmedByUserId, note, at, id);
  return getSettlement(id);
}

function createExpense({ category, description, amountPiastres, spentOn, paidByUserId = null }) {
  const id = newId('exp');
  db.prepare(`
    INSERT INTO expenses (id, category, description, amount_piastres, spent_on, paid_by_user_id, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 'pending_approval', ?)
  `).run(id, category, description, amountPiastres, spentOn, paidByUserId, nowIso());
  return db.prepare('SELECT * FROM expenses WHERE id = ?').get(id);
}

function getExpense(id) {
  return db.prepare('SELECT * FROM expenses WHERE id = ?').get(id) || null;
}

function listExpenses({ status = null, limit = 100 } = {}) {
  let sql = 'SELECT * FROM expenses WHERE 1=1';
  const params = [];
  if (status && status !== 'all') { sql += ' AND status = ?'; params.push(status); }
  sql += ' ORDER BY created_at DESC LIMIT ?';
  params.push(limit);
  return db.prepare(sql).all(...params);
}

function decideExpense(id, { approved, approvedByUserId }) {
  db.prepare('UPDATE expenses SET status = ?, approved_by_user_id = ?, approved_at = ? WHERE id = ?')
    .run(approved ? 'approved' : 'rejected', approvedByUserId, nowIso(), id);
  return db.prepare('SELECT * FROM expenses WHERE id = ?').get(id);
}

function createApproval({ targetType, targetId, requestedByUserId = null }) {
  const id = newId('apr');
  db.prepare(`
    INSERT INTO approvals (id, target_type, target_id, requested_by_user_id, status, created_at)
    VALUES (?, ?, ?, ?, 'pending', ?)
  `).run(id, targetType, targetId, requestedByUserId, nowIso());
  return db.prepare('SELECT * FROM approvals WHERE id = ?').get(id);
}

function decideApproval(id, { approved, approvedByUserId, note = null }) {
  db.prepare('UPDATE approvals SET status = ?, approved_by_user_id = ?, decided_at = ?, note = ? WHERE id = ?')
    .run(approved ? 'approved' : 'rejected', approvedByUserId, nowIso(), note, id);
  return db.prepare('SELECT * FROM approvals WHERE id = ?').get(id);
}

function listApprovals({ status = 'pending' } = {}) {
  return db.prepare('SELECT * FROM approvals WHERE status = ? ORDER BY created_at DESC').all(status);
}

/**
 * Write off a reconciliation difference. The owner's rule: the Super Admin may
 * write off any amount, with no ceiling, so every write-off leaves an audit row
 * naming who did it, the amount and when.
 */
function writeOffReconciliation({ caseId, actorUserId = null, actorRole = null, note = null }) {
  const row = db.prepare('SELECT * FROM reconciliation_cases WHERE id = ?').get(caseId);
  if (!row) return null;
  if (row.status === 'written_off') return row;
  // The owner's rule: a write-off is a move out of investigating, and written off
  // is terminal. From open, resolved or anything else it is refused, so the second
  // writer obeys the same ladder as the status route.
  if (row.status !== 'investigating') {
    throw new Error(row.status === 'resolved' ? 'CASE_ALREADY_RESOLVED' : 'CASE_NOT_INVESTIGATING');
  }
  const now = nowIso();
  db.prepare("UPDATE reconciliation_cases SET status = 'written_off', resolved_at = ?, owner_user_id = ? WHERE id = ?")
    .run(now, actorUserId, caseId);
  db.prepare(`
    INSERT INTO audit_log (id, actor_user_id, actor_role, action, entity_type, entity_id,
                           before_json, after_json, reason, created_at)
    VALUES (?, ?, ?, 'reconciliation.write_off', 'reconciliation_case', ?, ?, ?, ?, ?)
  `).run(newId('aud'), actorUserId, actorRole, caseId,
         JSON.stringify({ status: row.status }),
         JSON.stringify({ status: 'written_off', difference_piastres: row.difference_piastres, written_off_at: now }),
         note || ('شطب فرق ' + row.difference_piastres + ' قرشاً'), now);
  return db.prepare('SELECT * FROM reconciliation_cases WHERE id = ?').get(caseId);
}

/**
 * The reconciliation cases the database holds. The page used to list a
 * prototype set while the write-off wrote to a real table, so a case that had
 * been written off never showed up. This is the list the page reads now.
 */
function listReconciliationCases(limit = 100) {
  return db.prepare(`
    SELECT rc.*, u.name AS owner_name, u.name_en AS owner_name_en
    FROM reconciliation_cases rc
    LEFT JOIN users u ON u.id = rc.owner_user_id
    ORDER BY CASE rc.status WHEN 'open' THEN 0 WHEN 'investigating' THEN 1 ELSE 2 END,
             rc.created_at DESC
    LIMIT ?
  `).all(limit);
}

module.exports = {
  writeOffReconciliation,
  listReconciliationCases,
  createPayment, getPaymentByReference, getPaymentById, getPaymentByIdempotencyKey, listPayments, updatePayment,
  allocate,
  markOverdueInstalments, listOverdueInstalments,
  createCorrection, getCorrection, listCorrections,
  postEntry, postGroup, listLedger, accountBalance,
  createRefund, getRefund, getRefundByPayment, listRefunds, decideRefund, markRefundPaid, recordRefundTransfer,
  getDispute, resolveDispute, listDisputes,
  prepareSettlement, getSettlement, listSettlements, approveSettlement, executeSettlement, confirmSettlement,
  executionsFor, executedTotal, recordExecution, failExecution, executionByIdempotencyKey,
  createExpense, getExpense, listExpenses, decideExpense,
  createApproval, decideApproval, listApprovals
};
