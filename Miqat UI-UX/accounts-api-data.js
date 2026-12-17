/**
 * MIQAT — ACCOUNTS PORTAL DATA SOURCE (live API, no prototype data)
 *
 * The accounts pages were written against `accounts-mock-data.js`, a prototype
 * file that held invented refunds, settlements, ledger rows and payroll in the
 * browser. This file replaces it for the money areas: same names the pages
 * already call, but every value comes from the server:
 *
 *   /api/accounts/portal/refunds          -> the refund requests (this file)
 *   /api/accounts/portal/verification     -> payments waiting for verification
 *   /api/accounts/portal/settlements      -> company settlements
 *   /api/accounts/portal/ledger           -> the ledger and its balances
 *   /api/accounts/portal/payroll          -> payroll records and the preview
 *   /api/accounts/portal/reconciliation   -> reconciliation cases
 *   /api/accounts/portal/summary          -> the counts on the dashboard
 *
 * The pages render synchronously, so these calls use a synchronous
 * XMLHttpRequest, exactly like `company-api-data.js`. If a request fails or the
 * session is not an accounts session, the calls return empty data. They never
 * invent a number.
 */
(function () {
  'use strict';

  var API_BASE = '';

  function authToken() {
    try { return localStorage.getItem('miqat_token'); } catch (e) { return null; }
  }

  function request(method, path, body) {
    var xhr = new XMLHttpRequest();
    try {
      xhr.open(method, API_BASE + path, false);
    } catch (e) {
      return { ok: false, status: 0, json: null, error: e.message };
    }
    xhr.setRequestHeader('Accept', 'application/json');
    var token = authToken();
    if (token) xhr.setRequestHeader('Authorization', 'Bearer ' + token);
    var payload = null;
    if (body !== undefined && body !== null) {
      xhr.setRequestHeader('Content-Type', 'application/json');
      payload = JSON.stringify(body);
    }
    try { xhr.send(payload); } catch (e) { return { ok: false, status: 0, json: null, error: e.message }; }
    var json = null;
    try { json = JSON.parse(xhr.responseText); } catch (e) { json = null; }
    return { ok: xhr.status >= 200 && xhr.status < 300, status: xhr.status, json: json, error: json && json.error };
  }

  function list(path) {
    var res = request('GET', path);
    if (!res.ok || !res.json) return [];
    return Array.isArray(res.json.data) ? res.json.data : [];
  }

  function obj(path) {
    var res = request('GET', path);
    if (!res.ok || !res.json) return null;
    return res.json.data || null;
  }

  /* ------------------------------------------------------------- refunds */

  // A failed read is not an empty register. The other accessors keep returning
  // [] so their callers stay simple, but the refund register is a screen made
  // of counts and money, so it reads through readRefunds() and carries ok:false.
  // That is what lets the page say it could not read the register instead of
  // printing a zero nothing measured.
  function readRefunds() {
    var res = request('GET', '/api/accounts/portal/refunds');
    if (!res.ok || !res.json || !Array.isArray(res.json.data)) {
      return { ok: false, rows: [], error: res.error || (res.json && res.json.error) || 'REFUNDS_UNREACHABLE' };
    }
    return { ok: true, rows: res.json.data, error: null };
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  // One moment, one formatter. The shared date field prints «12 ديسمبر 2026»,
  // so nothing a person reads on this page is a raw ISO string.
  function dayText(iso, withTime) {
    if (!iso) return null;
    if (window.MiqatDateField && window.MiqatDateField.parse && window.MiqatDateField.format) {
      var d = window.MiqatDateField.parse(iso);
      if (d) return window.MiqatDateField.format(d, withTime !== false);
    }
    var m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
    if (!m) return null;
    return m[3] + '/' + m[2] + '/' + m[1] + (withTime !== false && m[4] ? ' ' + m[4] + ':' + m[5] : '');
  }

  // What the refunds table records about one request, in the order it happens.
  var REFUND_STAMPS = ['created_at', 'approved_at', 'executed_at', 'transferred_at', 'customer_confirmed_at'];

  function latestStamp(row) {
    var best = null;
    REFUND_STAMPS.forEach(function (k) {
      var v = row[k];
      if (v && (!best || String(v) > String(best))) best = v;
    });
    return best;
  }

  // The state is read off the stored columns, never chosen for looks. Every
  // word below has a column behind it: refunds.status, approvals.status and
  // refunds.customer_confirmed_at.
  function refundState(row) {
    if (row.status === 'paid') return row.customer_confirmed_at ? 'refund_completed' : 'awaiting_customer_confirmation';
    if (row.status === 'approved') return 'approved_for_refund';
    if (row.status === 'rejected') return 'refund_rejected';
    if (row.approval_status === 'pending') return 'pending_admin_approval';
    if (row.approval_status === 'returned') return 'returned_for_review';
    return 'refund_requested';
  }

  // Money: what the row records, and nothing else. `approved_amount` stays null
  // until a decision stored one, `actually_refunded` stays null until the table
  // records an execution, and a remaining figure exists only for an approved
  // request. A null prints as a dash; it never becomes a zero.
  function mapRefund(row) {
    var amount = Number(row.amount_egp || 0);
    // What left is what the executions say left. The row's own amount is the request,
    // not the money: a request paid in two parts shows the part that has gone.
    var executedFromRows = (row.actually_refunded_piastres !== undefined && row.actually_refunded_piastres !== null)
      ? Number(row.actually_refunded_piastres) : null;
    var executed = row.status === 'paid' || (executedFromRows !== null && executedFromRows > 0)
      || Boolean(row.executed_at) || Boolean(row.transferred_at);
    var approved = (row.status === 'approved' || row.status === 'paid') ? amount : null;
    var paidOut = executedFromRows !== null ? executedFromRows : (executed ? amount : null);
    var remaining = approved === null ? null : Math.max(0, approved - (paidOut === null ? 0 : paidOut));
    return {
      id: row.reference || row.id,
      raw_id: row.id,
      booking_id: row.booking_reference || row.booking_id,
      company_id: row.company_id || null,
      company_ar: row.company_ar || null,
      company_en: row.company_en || null,
      customer_name_ar: row.customer_name || null,
      customer_name_en: row.customer_name || null,
      customer_phone: row.customer_phone || '',
      requested_by: row.requested_by_name || null,
      approved_by: row.approved_by_name || null,
      request_date_iso: row.created_at ? String(row.created_at).slice(0, 10) : null,
      raw_created_at: row.created_at || null,
      raw_approved_at: row.approved_at || null,
      raw_executed_at: row.executed_at || row.transferred_at || null,
      raw_confirmed_at: row.customer_confirmed_at || null,
      request_date: dayText(row.created_at, false),
      last_updated: dayText(latestStamp(row), true),
      refund_type: row.refund_type === 'partial' ? 'partial' : 'full',
      refund_type_ar: row.refund_type === 'partial' ? 'استرداد جزئي' : 'استرداد كامل',
      refund_type_en: row.refund_type === 'partial' ? 'Partial refund' : 'Full refund',
      status: refundState(row),
      raw_status: row.status,
      needs_admin_approval: Boolean(row.needs_admin_approval),
      financials: {
        requested_amount: amount,
        approved_amount: approved,
        actually_refunded: paidOut,
        remaining_to_refund: remaining
      }
    };
  }

  function inRange(iso, range) {
    if (!range || range === 'all') return true;
    if (!iso) return false;
    var now = new Date();
    var today = now.getFullYear() + '-' + pad2(now.getMonth() + 1) + '-' + pad2(now.getDate());
    var day = String(iso).slice(0, 10);
    if (range === 'today') return day === today;
    if (range === 'this_month') return day.slice(0, 7) === today.slice(0, 7);
    if (range === 'seven_days') {
      var from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
      var start = from.getFullYear() + '-' + pad2(from.getMonth() + 1) + '-' + pad2(from.getDate());
      return day >= start && day <= today;
    }
    return true;
  }

  function matchesRefundFilters(row, filters) {
    var f = filters || {};
    if (f.status && f.status !== 'all' && row.status !== f.status) return false;
    if (f.refund_type && f.refund_type !== 'all' && row.refund_type !== f.refund_type) return false;
    if (f.company && f.company !== 'all' && row.company_id !== f.company) return false;
    if (!inRange(row.request_date_iso, f.date_range)) return false;
    if (f.search) {
      var q = String(f.search).toLowerCase();
      var hay = [row.id, row.booking_id, row.customer_name_ar, row.customer_phone, row.requested_by]
        .filter(Boolean).join(' ').toLowerCase();
      if (hay.indexOf(q) === -1) return false;
    }
    return true;
  }

  function getRefundsList(filters) {
    return readRefunds().rows.map(mapRefund).filter(function (row) {
      return matchesRefundFilters(row, filters);
    });
  }

  // The six cards, each one a count or a sum over the rows that were read.
  // `totalRefunded` stays null while no row records an execution, so the card
  // prints a dash instead of a zero nobody measured.
  function summariseRefunds(rows) {
    var kpis = {
      totalRequests: rows.length,
      requiringReview: 0,
      pendingAdmin: 0,
      awaitingConfirmation: 0,
      totalRequested: 0,
      totalRefunded: null
    };
    rows.forEach(function (row) {
      if (row.status === 'refund_requested') kpis.requiringReview++;
      if (row.status === 'pending_admin_approval') kpis.pendingAdmin++;
      if (row.status === 'awaiting_customer_confirmation') kpis.awaitingConfirmation++;
      kpis.totalRequested += row.financials.requested_amount;
      if (row.financials.actually_refunded !== null) {
        kpis.totalRefunded = (kpis.totalRefunded || 0) + row.financials.actually_refunded;
      }
    });
    return kpis;
  }

  function getRefundsSummaryKPIs(filters) {
    return summariseRefunds(getRefundsList(filters));
  }

  // The recent-activity rail, built from the same rows: one event per stored
  // stamp, carrying that stamp's own time. Nothing here is a narrative the
  // table did not record.
  function recentActivities(rows, limit) {
    var events = [];
    rows.forEach(function (r) {
      var amount = Number(r.financials.requested_amount || 0).toLocaleString('en-US');
      var booking = r.booking_id || '—';
      function add(stampIso, action, badge, ar, en) {
        if (!stampIso) return;
        events.push({
          refund_id: r.id,
          action_type: action,
          status_badge: badge,
          title_ar: ar,
          title_en: en,
          desc_ar: 'الطلب ' + r.id + ' على الحجز ' + booking,
          desc_en: 'Request ' + r.id + ' on booking ' + booking,
          timestamp: dayText(stampIso, true),
          sort_key: String(stampIso)
        });
      }
      add(r.raw_created_at, 'refund_requested', 'refund_requested',
        'طلب استرداد جديد بمبلغ ' + amount + ' ج.م',
        'New refund request for ' + amount + ' EGP');
      // An approval event only for a request that is actually approved. A
      // rejected one keeps its decision time on the row, and reporting that as
      // an approval would say the opposite of what happened.
      if (r.status === 'approved_for_refund' || r.status === 'refund_completed' || r.status === 'awaiting_customer_confirmation') {
        add(r.raw_approved_at, 'admin_approved', 'approved_for_refund',
          'اعتماد الاسترداد' + (r.approved_by ? ' — ' + r.approved_by : ''),
          'Refund approved' + (r.approved_by ? ' — ' + r.approved_by : ''));
      }
      add(r.raw_executed_at, 'transfer_recorded', 'refund_completed',
        'صرف الاسترداد بمبلغ ' + amount + ' ج.م',
        'Refund paid out, ' + amount + ' EGP');
      add(r.raw_confirmed_at, 'customer_confirmed', 'refund_completed',
        'تأكيد العميل استلام المبلغ',
        'Customer confirmed receiving the money');
    });
    events.sort(function (a, b) { return b.sort_key.localeCompare(a.sort_key); });
    return events.slice(0, limit || 10);
  }

  function getRefundRecentActivities(limit) {
    var read = readRefunds();
    if (!read.ok) return [];
    return recentActivities(read.rows.map(mapRefund), limit);
  }

  /* ---------------------------------------------- the other money areas */

  function getVerificationQueue() {
    return list('/api/accounts/portal/verification');
  }

  function getSettlementsList() {
    return list('/api/accounts/portal/settlements');
  }

  function getLedgerEntries(filters) {
    var f = filters || {};
    var qs = [];
    if (f.bookingId) qs.push('bookingId=' + encodeURIComponent(f.bookingId));
    if (f.accountCode) qs.push('accountCode=' + encodeURIComponent(f.accountCode));
    return list('/api/accounts/portal/ledger' + (qs.length ? '?' + qs.join('&') : ''));
  }

  function getLedgerBalances() {
    return obj('/api/accounts/portal/ledger/balances');
  }

  function getPayroll(year, month) {
    var qs = [];
    if (year) qs.push('year=' + encodeURIComponent(year));
    if (month) qs.push('month=' + encodeURIComponent(month));
    return obj('/api/accounts/portal/payroll' + (qs.length ? '?' + qs.join('&') : ''));
  }

  function getReconciliationCases() {
    return list('/api/accounts/portal/reconciliation');
  }

  function getSummary() {
    return obj('/api/accounts/portal/summary');
  }

  /* ------------------------------------------------------------ actions */

  function confirmPayment(reference, note) {
    return request('POST', '/api/accounts/portal/verification/' + encodeURIComponent(reference) + '/confirm', { note: note || null });
  }

  function rejectPayment(reference, note) {
    return request('POST', '/api/accounts/portal/verification/' + encodeURIComponent(reference) + '/reject', { note: note });
  }

  function prepareRefund(body) {
    return request('POST', '/api/accounts/portal/refunds', body);
  }

  function decideRefund(id, approved, note) {
    return request('POST', '/api/accounts/portal/refunds/' + encodeURIComponent(id) + '/decision', { approved: Boolean(approved), note: note || null });
  }

  function prepareSettlement(bookingId) {
    return request('POST', '/api/accounts/portal/settlements', { bookingId: bookingId });
  }

  function approveSettlement(id) {
    return request('POST', '/api/accounts/portal/settlements/' + encodeURIComponent(id) + '/approve', {});
  }

  function runPayroll(year, month) {
    return request('POST', '/api/accounts/portal/payroll/run', { year: year, month: month });
  }

  /* --------------------------------------- one refund, in full detail */

  function egp(piastres) { return Math.round(Number(piastres || 0)) / 100; }

  function stamp(iso) {
    if (!iso) return null;
    return String(iso).replace('T', ' ').slice(0, 16);
  }

  function detailStatus(refund, openDispute) {
    if (openDispute) return 'refund_dispute';
    if (refund.status === 'requested') return 'pending_admin_approval';
    if (refund.status === 'approved') return 'approved_for_refund';
    // A rejected refund is refused, not sent back. The screen said «مُعاد للمراجعة»
    // (returned for review) over a decision that ends the request.
    if (refund.status === 'rejected') return 'refund_rejected';
    if (refund.status === 'paid') return 'refund_completed';
    return 'under_review';
  }

  function logEntry(o) {
    return {
      id: o.id,
      timestamp: o.at || '',
      sort_key: o.at || '',
      actor_ar: o.actor || 'النظام',
      actor_en: o.actor || 'System',
      role_ar: o.role_ar || 'موظف الحسابات المالية',
      role_en: o.role_en || 'Accounts Officer',
      action_type: o.kind,
      title_ar: o.title_ar,
      title_en: o.title_en,
      desc_ar: o.desc_ar || '',
      desc_en: o.desc_en || ''
    };
  }

  // The audit trail of one refund, built from the rows that actually exist:
  // the request, each admin decision, each adjustment and its decision, each
  // note, each dispute, the transfer, the receipt and the reminder.
  function buildActivityLog(d) {
    var out = [];
    var refund = d.refund || {};
    var approvals = d.approvals || [];

    out.push(logEntry({
      id: 'log-request',
      at: dayText(refund.created_at, true),
      actor: (approvals[0] && approvals[0].requested_by_name) || 'النظام',
      kind: 'request_submitted',
      title_ar: 'تقديم طلب استرداد',
      title_en: 'Refund Requested',
      desc_ar: 'طلب استرداد بمبلغ ' + egp(refund.amount_piastres) + ' ج.م للحجز ' + ((d.booking && d.booking.reference) || '') + '. السبب: ' + (refund.reason || ''),
      desc_en: 'Refund of ' + egp(refund.amount_piastres) + ' EGP requested for booking ' + ((d.booking && d.booking.reference) || '') + '. Reason: ' + (refund.reason || '')
    }));

    approvals.forEach(function (a, i) {
      if (!a.decided_at) return;
      var approved = a.status === 'approved';
      out.push(logEntry({
        id: 'log-appr-' + i,
        at: dayText(a.decided_at, true),
        actor: a.approved_by_name || null,
        role_ar: 'مدير النظام',
        role_en: 'Administrator',
        kind: approved ? 'admin_approved' : 'admin_returned',
        title_ar: approved ? 'اعتماد طلب الاسترداد' : 'إعادة الطلب للمراجعة',
        title_en: approved ? 'Refund Approved' : 'Refund Returned',
        desc_ar: a.note || (approved ? 'تم اعتماد الطلب من الإدارة' : 'تم إعادة الطلب للمراجعة'),
        desc_en: a.note || (approved ? 'Approved by the administrator' : 'Returned for review by the administrator')
      }));
    });

    (d.adjustments || []).forEach(function (adj, i) {
      out.push(logEntry({
        id: 'log-adj-' + i,
        at: dayText(adj.created_at, true),
        actor: adj.requested_by_name || null,
        kind: 'amount_adjustment_requested',
        title_ar: 'طلب تعديل مبلغ الاسترداد',
        title_en: 'Refund Amount Adjustment Requested',
        desc_ar: 'من ' + egp(adj.previous_amount_piastres) + ' إلى ' + egp(adj.new_amount_piastres) + ' ج.م. السبب: ' + adj.reason + (adj.status === 'superseded' ? ' (استُبدل بطلب أحدث)' : ''),
        desc_en: 'From ' + egp(adj.previous_amount_piastres) + ' to ' + egp(adj.new_amount_piastres) + ' EGP. Reason: ' + adj.reason + (adj.status === 'superseded' ? ' (superseded)' : '')
      }));
      if (adj.decided_at) {
        out.push(logEntry({
          id: 'log-adj-dec-' + i,
          at: dayText(adj.decided_at, true),
          actor: null,
          role_ar: 'مدير النظام',
          role_en: 'Administrator',
          kind: 'amount_adjustment_' + adj.status,
          title_ar: adj.status === 'approved' ? 'اعتماد تعديل المبلغ' : (adj.status === 'rejected' ? 'رفض تعديل المبلغ' : 'استبدال تعديل المبلغ'),
          title_en: adj.status === 'approved' ? 'Adjustment Approved' : (adj.status === 'rejected' ? 'Adjustment Rejected' : 'Adjustment Superseded'),
          desc_ar: 'المبلغ المعتمد الآن ' + egp(adj.new_amount_piastres) + ' ج.م',
          desc_en: 'Approved amount is now ' + egp(adj.new_amount_piastres) + ' EGP'
        }));
      }
    });

    (d.notes || []).forEach(function (n, i) {
      out.push(logEntry({
        id: 'log-note-' + i,
        at: dayText(n.created_at, true),
        actor: n.author_name || null,
        kind: 'internal_note',
        title_ar: 'ملاحظة داخلية',
        title_en: 'Internal Note',
        desc_ar: n.body,
        desc_en: n.body
      }));
    });

    (d.disputes || []).forEach(function (x, i) {
      out.push(logEntry({
        id: 'log-disp-' + i,
        at: dayText(x.opened_at, true),
        actor: null,
        kind: 'dispute_opened',
        title_ar: 'فتح نزاع مالي',
        title_en: 'Dispute Opened',
        desc_ar: x.reason,
        desc_en: x.reason
      }));
      if (x.resolved_at) {
        out.push(logEntry({
          id: 'log-disp-res-' + i,
          at: dayText(x.resolved_at, true),
          actor: null,
          role_ar: 'مدير النظام',
          role_en: 'Administrator',
          kind: 'dispute_resolved',
          title_ar: 'تسوية النزاع المالي',
          title_en: 'Dispute Resolved',
          desc_ar: x.resolution || '',
          desc_en: x.resolution || ''
        }));
      }
    });

    // One entry per actual transfer. The old shape logged a single "transfer recorded"
    // for the whole request, so a split payment left one line claiming the full amount.
    var executionsForLog = (d.executions && d.executions.length ? d.executions : (d.transfers || []));
    executionsForLog.forEach(function (t, i) {
      var when = t.executed_at || t.transferred_at;
      if (!when) return;
      var ref = t.bank_reference || t.transfer_reference || null;
      out.push(logEntry({
        id: 'log-transfer-' + (t.id || i),
        at: dayText(when, true),
        actor: t.transfered_by_name || t.recorded_by || null,
        kind: 'transfer_recorded',
        title_ar: 'تسجيل تحويل مالي',
        title_en: 'Transfer Recorded',
        desc_ar: 'تم تحويل ' + egp(t.amount_piastres) + ' ج.م' + (ref ? '. مرجع البنك: ' + ref : '') + (t.failed_at ? ' (التحويل فشل)' : ''),
        desc_en: 'Transferred ' + egp(t.amount_piastres) + ' EGP' + (ref ? '. Bank reference: ' + ref : '') + (t.failed_at ? ' (the transfer failed)' : '')
      }));
    });

    if (refund.customer_confirmed_at) {
      out.push(logEntry({
        id: 'log-receipt',
        at: dayText(refund.customer_confirmed_at, true),
        actor: (d.booking && d.booking.customer_name) || null,
        role_ar: 'العميل',
        role_en: 'Customer',
        kind: 'customer_confirmed',
        title_ar: 'تأكيد العميل استلام المبلغ',
        title_en: 'Customer Confirmed Receipt',
        desc_ar: 'أكد العميل استلام مبلغ الاسترداد',
        desc_en: 'Customer confirmed receiving the refund'
      }));
    }

    if (refund.reminder_due_at) {
      out.push(logEntry({
        id: 'log-reminder',
        at: dayText(refund.reminder_due_at, true),
        actor: null,
        kind: 'reminder_scheduled',
        title_ar: 'جدولة تذكير متابعة',
        title_en: 'Follow-up Reminder Scheduled',
        desc_ar: 'متابعة مستحقة في ' + dayText(refund.reminder_due_at, true) + ' بانتظار: ' + (refund.reminder_waiting_on || ''),
        desc_en: 'Follow-up due ' + refund.reminder_due_at + ', waiting on: ' + (refund.reminder_waiting_on || '')
      }));
    }

    out.sort(function (a, b) { return String(b.sort_key).localeCompare(String(a.sort_key)); });
    return out;
  }

  // The refund detail page's data, mapped from the route's own answer. Every
  // value below is a stored column: the requester, the booking's payment rows,
  // the decision and execution stamps. Where the tables hold nothing the field
  // is null and the page prints a dash.
  var PAYMENT_METHOD_TEXT = {
    card: { ar: 'بطاقة بنكية', en: 'Bank card' },
    instapay: { ar: 'إنستاباي', en: 'InstaPay' },
    vodafone_cash: { ar: 'فودافون كاش', en: 'Vodafone Cash' },
    etisalat_cash: { ar: 'اتصالات كاش', en: 'Etisalat Cash' },
    fawry: { ar: 'فوري', en: 'Fawry' },
    wallet: { ar: 'محفظة إلكترونية', en: 'Digital wallet' },
    bank_transfer: { ar: 'تحويل بنكي', en: 'Bank transfer' },
    cash: { ar: 'نقداً بمقر ميقات', en: 'Cash at office' }
  };

  var PAYMENT_STATUS_TEXT = {
    initiated: { ar: 'بدأت', en: 'Initiated' },
    pending: { ar: 'بانتظار السداد', en: 'Pending' },
    paid: { ar: 'مسددة', en: 'Paid' },
    failed: { ar: 'فشلت', en: 'Failed' },
    cancelled: { ar: 'ملغاة', en: 'Cancelled' },
    refunded: { ar: 'مستردة', en: 'Refunded' },
    partially_refunded: { ar: 'مستردة جزئياً', en: 'Partially refunded' }
  };

  var VERIFICATION_TEXT = {
    pending_review: { ar: 'بانتظار المطابقة البنكية', en: 'Awaiting bank reconciliation' },
    verified: { ar: 'معتمدة دفترياً', en: 'Verified in the ledger' },
    rejected: { ar: 'مرفوضة', en: 'Rejected' }
  };

  function paymentRow(p) {
    var method = PAYMENT_METHOD_TEXT[p.method] || { ar: null, en: null };
    var status = PAYMENT_STATUS_TEXT[p.status] || { ar: null, en: null };
    var verification = VERIFICATION_TEXT[p.verification_status] || { ar: null, en: null };
    return {
      id: p.reference || p.id,
      date: dayText(p.paid_at || p.created_at, false),
      method_ar: method.ar,
      method_en: method.en,
      amount: egp(p.amount_piastres),
      status_ar: status.ar,
      status_en: status.en,
      verification_ar: verification.ar,
      verification_en: verification.en,
      eligible: p.verification_status === 'verified'
    };
  }

  function mapRefundDetail(d) {
    if (!d || !d.refund) return null;
    var refund = d.refund;
    var f = d.financials || {};
    var b = d.booking || {};
    var company = d.company || {};
    var cancel = d.cancellation || null;
    var openDispute = (d.disputes || []).filter(function (x) { return x.status === 'open'; })[0] || null;
    var lastDispute = (d.disputes || []).slice(-1)[0] || null;
    var status = detailStatus(refund, openDispute);

    function figure(v) { return (v === null || v === undefined) ? null : egp(v); }

    var requested = figure(f.requested_piastres);
    var approved = figure(f.approved_piastres);
    var refunded = figure(f.actually_refunded_piastres);
    var remaining = figure(f.remaining_piastres);

    var transfers = (d.transfers || []).map(function (t) {
      return {
        id: t.transfer_reference || t.id,
        transfer_ref: t.transfer_reference || null,
        date: dayText(t.transferred_at, true),
        amount: figure(t.amount_piastres),
        recipient_details: b.customer_phone || null,
        recipient_name: b.customer_name || null,
        recorded_by: t.recorded_by_name || t.transferred_by_name || null,
        // The transfer row records the reference and the amount; the method and
        // the employee are not on it, so the screen says they are not recorded
        // instead of printing "undefined".
        method_ar: t.method_ar || null,
        method_en: t.method_en || null,
        employee: t.transferred_by_name || null,
        customer_confirmed: Boolean(t.customer_confirmed_at)
      };
    });

    return {
      id: refund.reference,
      raw_id: refund.id,
      booking_id: b.reference || refund.booking_id,
      customer_id: b.customer_phone || null,
      customer_name_ar: b.customer_name || null,
      customer_name_en: b.customer_name || null,
      customer_phone: b.customer_phone || null,
      customer_email: b.customer_email || null,
      customer_national_id: null,
      company_id: company.id || null,
      company_name_ar: company.name_ar || null,
      company_name_en: company.name_en || company.name_ar || null,
      // «جهة الطلب» is the staff member the row records as having opened the
      // request. The table has no customer-against-company source column, and
      // the note under the header says so.
      request_source: null,
      requested_by: refund.requested_by_name || null,
      source_ar: refund.requested_by_name || null,
      source_en: refund.requested_by_name || null,
      request_date: dayText(refund.created_at, true),
      last_updated: dayText(latestStamp(refund), true),
      refund_type: refund.refund_type,
      refund_type_ar: refund.refund_type === 'partial' ? 'استرداد جزئي' : 'استرداد كامل',
      refund_type_en: refund.refund_type === 'partial' ? 'Partial Refund' : 'Full Refund',
      status: status,
      raw_status: refund.status,
      can_be_approved: Boolean(refund.can_be_approved),
      blocked_by_dispute: Boolean(refund.blocked_by_dispute),
      cancellation: cancel ? {
        id: cancel.id,
        date: dayText(cancel.created_at, false),
        reason_ar: cancel.reason,
        reason_en: cancel.reason,
        // What the platform actually computes, not a cancellation policy it
        // does not hold.
        policy_type_ar: 'لا تطبق المنصة رسوم إلغاء: الحد الأقصى للاسترداد هو المدفوعات المعتمدة دفترياً ناقص الاستردادات السابقة المدفوعة.',
        policy_type_en: 'The platform applies no cancellation fee: the refundable limit is the verified payments minus earlier paid refunds.',
        deduction_fee: figure(f.policy_deduction_piastres),
        attachments: []
      } : null,
      booking: {
        program_ar: b.program_ar || null,
        program_en: b.program_en || b.program_ar || null,
        travelers_count: b.travelers_count || null,
        total_price: figure(f.booking_total_piastres),
        room_type_ar: null,
        room_type_en: null,
        departure_date: dayText(b.departure_date, false),
        return_date: dayText(b.return_date, false)
      },
      payments: (d.payments || []).map(paymentRow),
      financials: {
        booking_total: figure(f.booking_total_piastres),
        total_paid_records: figure(f.total_paid_piastres),
        eligible_approved_payments: figure(f.eligible_approved_piastres),
        pending_payments: figure(f.pending_payments_piastres),
        policy_deduction: figure(f.policy_deduction_piastres),
        previous_refunds: figure(f.previous_refunds_piastres),
        max_refundable_limit: figure(f.max_refundable_piastres),
        requested_amount: requested,
        approved_amount: approved,
        actually_refunded: refunded,
        remaining_to_refund: remaining,
        requested_exceeds_limit: Boolean(f.requested_exceeds_limit),
        adjustment: f.adjustment ? {
          original_amount: figure(f.adjustment.previous_amount_piastres),
          adjusted_amount: figure(f.adjustment.new_amount_piastres),
          reason_ar: f.adjustment.reason,
          reason_en: f.adjustment.reason,
          employee_ar: f.adjustment.approved_by_name || null,
          employee_en: f.adjustment.approved_by_name || null,
          timestamp: dayText(f.adjustment.approved_at, true)
        } : null
      },
      transfers: transfers,
      separation_of_duties: d.separation_of_duties || null,
      customer_confirmation: {
        is_confirmed: Boolean(refund.customer_confirmed_at),
        confirmed_at: dayText(refund.customer_confirmed_at, true),
        miqat_confirmed_at: dayText((d.transfer && d.transfer.transferred_at) || refund.transferred_at, true),
        miqat_confirmed_by: null,
        channel: null
      },
      dispute: lastDispute ? {
        is_disputed: lastDispute.status === 'open',
        dispute_id: lastDispute.id,
        dispute_reason_ar: lastDispute.reason,
        dispute_reason_en: lastDispute.reason,
        status: lastDispute.status,
        resolution: lastDispute.resolution || null,
        opened_at: dayText(lastDispute.opened_at, true),
        resolved_at: dayText(lastDispute.resolved_at, true)
      } : null,
      automated_reminders: {
        is_active: Boolean(refund.reminder_due_at) && !refund.customer_confirmed_at,
        due_at: dayText(refund.reminder_due_at, true),
        waiting_on: refund.reminder_waiting_on || null
      },
      activity_log: buildActivityLog(d),
      internal_notes: (d.notes || []).map(function (n) {
        return { id: n.id, text: n.body, author_ar: n.author_name || null, author_en: n.author_name || null, timestamp: dayText(n.created_at, true) };
      })
    };
  }

  var ERROR_TEXT = {
    ADMIN_ONLY: 'هذا الإجراء للإدارة فقط / This action is for the administrator',
    TRANSFER_NOT_RECORDED: 'سجّل أمر التحويل أولاً / Record the transfer first',
    TRANSFER_ALREADY_RECORDED: 'أمر التحويل مسجل بالفعل / A transfer is already recorded',
    RECEIPT_ALREADY_CONFIRMED: 'تأكيد الاستلام مسجل بالفعل / Receipt already confirmed',
    REFUND_DISPUTE_OPEN: 'لا يمكن الاعتماد ونزاع مفتوح / An open dispute blocks approval',
    DISPUTE_ALREADY_OPEN: 'يوجد نزاع مفتوح بالفعل / A dispute is already open',
    DISPUTE_NOT_OPEN: 'لا يوجد نزاع مفتوح / No open dispute',
    DISPUTE_REASON_REQUIRED: 'سبب النزاع مطلوب / A dispute reason is required',
    DISPUTE_RESOLUTION_REQUIRED: 'تفاصيل التسوية مطلوبة / A resolution is required',
    ADJUSTMENT_AMOUNT_REQUIRED: 'المبلغ الجديد مطلوب / A new amount is required',
    ADJUSTMENT_REASON_REQUIRED: 'سبب التعديل مطلوب / A reason is required',
    ADJUSTMENT_NO_CHANGE: 'المبلغ الجديد مطابق للحالي / The new amount is the same',
    REMINDER_DATE_REQUIRED: 'تاريخ التذكير مطلوب / A due date is required',
    REMINDER_TARGET_REQUIRED: 'حدد من تنتظره / Say who the reminder waits on',
    REFUND_ALREADY_PAID: 'الاسترداد منفذ بالفعل / The refund is already paid',
    REFUND_REJECTED: 'الطلب مرفوض / The refund was rejected',
    REFUND_NOT_FOUND: 'طلب الاسترداد غير موجود / Refund not found'
  };

  function failure(res) {
    var code = (res.json && (res.json.code || (res.json.error && res.json.error.code))) || null;
    var message = ERROR_TEXT[code] || (res.json && (res.json.message || (res.json.error && res.json.error.message))) || 'تعذر تنفيذ الإجراء / The action failed';
    return { success: false, error: message, code: code, status: res.status };
  }

  function act(method, path, body) {
    var res = request(method, path, body || {});
    if (!res.ok) return failure(res);
    return { success: true, data: res.json ? res.json.data : null };
  }

  function refundPath(id, suffix) {
    return '/api/accounts/portal/refunds/' + encodeURIComponent(id) + (suffix || '');
  }

  function getRefundDetails(id) {
    if (!id) return null;
    return mapRefundDetail(obj(refundPath(id)));
  }

  function addRefundInternalNote(id, text) {
    return act('POST', refundPath(id, '/notes'), { body: text });
  }

  function adjustRefundAmount(id, amountEgp, reason) {
    return act('POST', refundPath(id, '/adjustments'), { amountPiastres: Math.round(Number(amountEgp) * 100), reason: reason });
  }

  function accountsApproveRefund(id) {
    return act('POST', refundPath(id, '/decision'), { approved: true });
  }

  function adminApproveRefund(id) {
    return act('POST', refundPath(id, '/decision'), { approved: true });
  }

  function adminReturnRefund(id, reason) {
    return act('POST', refundPath(id, '/decision'), { approved: false, note: reason });
  }

  function recordRefundTransfer(id, data) {
    var d = data || {};
    return act('POST', refundPath(id, '/transfer'), {
      bankReference: d.transfer_ref || null,
      amountPiastres: d.amount ? Math.round(Number(d.amount) * 100) : null,
      method: d.method || null,
      recipientDetails: d.recipient_details || null,
      note: d.notes_en || d.notes_ar || null
    });
  }

  function confirmCustomerRefundReceipt(id, data) {
    var d = data || {};
    return act('POST', refundPath(id, '/confirm-receipt'), { channel: d.channel || null, note: d.notes_en || d.notes_ar || null });
  }

  function openRefundDispute(id, data) {
    var d = data || {};
    return act('POST', refundPath(id, '/disputes'), {
      reason: d.reason_ar || d.reason_en || '',
      claimedDifferencePiastres: d.claimed_difference ? Math.round(Number(d.claimed_difference) * 100) : null
    });
  }

  function resolveRefundDispute(id, data) {
    var d = data || {};
    return act('POST', refundPath(id, '/disputes/resolve'), { resolution: d.notes_ar || d.notes_en || '' });
  }

  function scheduleRefundReminder(id, data) {
    var d = data || {};
    var hours = Number(d.interval_hours) || 24;
    var due = new Date(Date.now() + hours * 3600 * 1000).toISOString().slice(0, 10);
    return act('POST', refundPath(id, '/reminder'), { dueAt: due, waitingOn: 'العميل / Customer' });
  }

  /* ------------------------------------------------------- the shell */

  var EMPTY = [];

  var AccountsApiData = {
    isLive: true,
    readRefunds: readRefunds,
    matchesRefundFilters: matchesRefundFilters,
    mapRefund: mapRefund,
    summariseRefunds: summariseRefunds,
    recentActivities: recentActivities,
    getRefundsList: getRefundsList,
    getRefundsSummaryKPIs: getRefundsSummaryKPIs,
    getRefundRecentActivities: getRefundRecentActivities,
    getVerificationQueue: getVerificationQueue,
    getSettlementsList: getSettlementsList,
    getLedgerEntries: getLedgerEntries,
    getLedgerBalances: getLedgerBalances,
    getPayroll: getPayroll,
    getReconciliationCases: getReconciliationCases,
    getSummary: getSummary,
    confirmPayment: confirmPayment,
    rejectPayment: rejectPayment,
    prepareRefund: prepareRefund,
    decideRefund: decideRefund,
    prepareSettlement: prepareSettlement,
    approveSettlement: approveSettlement,
    runPayroll: runPayroll,
    getRefundDetails: getRefundDetails,
    addRefundInternalNote: addRefundInternalNote,
    adjustRefundAmount: adjustRefundAmount,
    accountsApproveRefund: accountsApproveRefund,
    adminApproveRefund: adminApproveRefund,
    adminReturnRefund: adminReturnRefund,
    recordRefundTransfer: recordRefundTransfer,
    confirmCustomerRefundReceipt: confirmCustomerRefundReceipt,
    openRefundDispute: openRefundDispute,
    resolveRefundDispute: resolveRefundDispute,
    scheduleRefundReminder: scheduleRefundReminder,
    getDashboardKPIs: function () { return {}; },
    getDailyActivityTrends: function () { return EMPTY; },
    getCollectionsBreakdown: function () { return EMPTY; },
    getPendingActions: function () { return EMPTY; },
    getFilteredTransactions: function () { return EMPTY; },
    getFilteredCustomers: function () { return EMPTY; },
    getFilteredActivities: function () { return EMPTY; },
    TRANSACTIONS: EMPTY
  };

  window.AccountsApiData = AccountsApiData;
  window.AccountsMockData = AccountsApiData;
})();
