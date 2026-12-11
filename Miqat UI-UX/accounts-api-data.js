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

  function refundStatus(row) {
    if (row.status === 'requested') return 'pending_admin_approval';
    if (row.status === 'approved') return 'approved_for_refund';
    if (row.status === 'paid') return 'refund_completed';
    if (row.status === 'rejected') return 'returned_for_review';
    return 'under_review';
  }

  function mapRefund(row) {
    var amount = Number(row.amount_egp || 0);
    return {
      id: row.reference || row.id,
      raw_id: row.id,
      booking_id: row.booking_reference || row.booking_id,
      company_id: row.company_id || null,
      customer_name_ar: row.customer_name || '',
      customer_name_en: row.customer_name || '',
      customer_phone: row.customer_phone || '',
      source_ar: 'ميقات',
      source_en: 'Miqat',
      request_date: String(row.created_at || '').slice(0, 10),
      refund_type_ar: row.refund_type === 'partial' ? 'استرداد جزئي' : 'استرداد كامل',
      refund_type_en: row.refund_type === 'partial' ? 'Partial refund' : 'Full refund',
      status: refundStatus(row),
      raw_status: row.status,
      needs_admin_approval: Boolean(row.needs_admin_approval),
      financials: {
        requested_amount: amount,
        approved_amount: row.status === 'requested' ? null : amount,
        actually_refunded: row.status === 'paid' ? amount : 0,
        remaining_to_refund: row.status === 'paid' ? 0 : amount
      }
    };
  }

  function matchesRefundFilters(row, filters) {
    var f = filters || {};
    if (f.status && f.status !== 'all' && row.status !== f.status) return false;
    if (f.refund_type && f.refund_type !== 'all' && row.refund_type !== f.refund_type) return false;
    if (f.company && f.company !== 'all' && row.company_id !== f.company) return false;
    if (f.search) {
      var q = String(f.search).toLowerCase();
      var hay = [row.id, row.booking_id, row.customer_name_en, row.customer_phone].join(' ').toLowerCase();
      if (hay.indexOf(q) === -1) return false;
    }
    return true;
  }

  function getRefundsList(filters) {
    return list('/api/accounts/portal/refunds').map(mapRefund).filter(function (row) {
      return matchesRefundFilters(row, filters);
    });
  }

  function getRefundsSummaryKPIs(filters) {
    var rows = getRefundsList(filters);
    var kpis = {
      totalRequests: rows.length,
      requiringReview: 0,
      pendingAdmin: 0,
      awaitingConfirmation: 0,
      totalRequested: 0,
      totalRefunded: 0
    };
    rows.forEach(function (row) {
      if (row.status === 'under_review') kpis.requiringReview++;
      if (row.status === 'pending_admin_approval') kpis.pendingAdmin++;
      if (row.status === 'approved_for_refund') kpis.awaitingConfirmation++;
      kpis.totalRequested += row.financials.requested_amount;
      kpis.totalRefunded += row.financials.actually_refunded;
    });
    return kpis;
  }

  function getRefundRecentActivities(limit) {
    var rows = list('/api/accounts/portal/refunds');
    var events = [];
    rows.forEach(function (row) {
      var when = String(row.created_at || '').replace('T', ' ').slice(0, 16);
      var ref = row.reference || row.id;
      var amount = Number(row.amount_egp || 0);
      events.push({
        refund_id: ref,
        action_type: 'refund_requested',
        status_badge: 'pending_admin_approval',
        title_ar: 'طلب استرداد جديد ' + ref,
        title_en: 'New refund request ' + ref,
        desc_ar: 'طلب استرداد بمبلغ ' + amount.toLocaleString('en-US') + ' ج.م على الحجز ' + (row.booking_reference || ''),
        desc_en: 'A refund of ' + amount.toLocaleString('en-US') + ' EGP on booking ' + (row.booking_reference || ''),
        timestamp: when,
        sort_key: String(row.created_at || '')
      });
      if (row.status === 'paid') {
        events.push({
          refund_id: ref,
          action_type: 'admin_approved',
          status_badge: 'refund_completed',
          title_ar: 'تم صرف الاسترداد ' + ref,
          title_en: 'Refund paid ' + ref,
          desc_ar: 'صُرف ' + amount.toLocaleString('en-US') + ' ج.م إلى وسيلة الدفع الأصلية',
          desc_en: amount.toLocaleString('en-US') + ' EGP returned to the original payment method',
          timestamp: when,
          sort_key: String(row.created_at || '')
        });
      }
    });
    events.sort(function (a, b) { return b.sort_key.localeCompare(a.sort_key); });
    return events.slice(0, limit || 10);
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
    if (refund.status === 'rejected') return 'returned_for_review';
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
      at: stamp(refund.created_at),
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
        at: stamp(a.decided_at),
        actor: a.approved_by_name || 'الإدارة',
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
        at: stamp(adj.created_at),
        actor: adj.requested_by_name || 'موظف الحسابات',
        kind: 'amount_adjustment_requested',
        title_ar: 'طلب تعديل مبلغ الاسترداد',
        title_en: 'Refund Amount Adjustment Requested',
        desc_ar: 'من ' + egp(adj.previous_amount_piastres) + ' إلى ' + egp(adj.new_amount_piastres) + ' ج.م. السبب: ' + adj.reason + (adj.status === 'superseded' ? ' (استُبدل بطلب أحدث)' : ''),
        desc_en: 'From ' + egp(adj.previous_amount_piastres) + ' to ' + egp(adj.new_amount_piastres) + ' EGP. Reason: ' + adj.reason + (adj.status === 'superseded' ? ' (superseded)' : '')
      }));
      if (adj.decided_at) {
        out.push(logEntry({
          id: 'log-adj-dec-' + i,
          at: stamp(adj.decided_at),
          actor: 'الإدارة',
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
        at: stamp(n.created_at),
        actor: n.author_name || 'موظف الحسابات',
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
        at: stamp(x.opened_at),
        actor: 'موظف الحسابات',
        kind: 'dispute_opened',
        title_ar: 'فتح نزاع مالي',
        title_en: 'Dispute Opened',
        desc_ar: x.reason,
        desc_en: x.reason
      }));
      if (x.resolved_at) {
        out.push(logEntry({
          id: 'log-disp-res-' + i,
          at: stamp(x.resolved_at),
          actor: 'الإدارة',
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

    if (refund.transferred_at) {
      out.push(logEntry({
        id: 'log-transfer',
        at: stamp(refund.transferred_at),
        actor: 'موظف الحسابات',
        kind: 'transfer_recorded',
        title_ar: 'تسجيل أمر التحويل المالي',
        title_en: 'Transfer Recorded',
        desc_ar: 'تم تحويل ' + egp(refund.amount_piastres) + ' ج.م' + (refund.transfer_reference ? '. مرجع البنك: ' + refund.transfer_reference : ''),
        desc_en: 'Transferred ' + egp(refund.amount_piastres) + ' EGP' + (refund.transfer_reference ? '. Bank reference: ' + refund.transfer_reference : '')
      }));
    }

    if (refund.customer_confirmed_at) {
      out.push(logEntry({
        id: 'log-receipt',
        at: stamp(refund.customer_confirmed_at),
        actor: (d.booking && d.booking.customer_name) || 'العميل',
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
        at: stamp(refund.reminder_due_at),
        actor: 'موظف الحسابات',
        kind: 'reminder_scheduled',
        title_ar: 'جدولة تذكير متابعة',
        title_en: 'Follow-up Reminder Scheduled',
        desc_ar: 'متابعة مستحقة في ' + refund.reminder_due_at + ' بانتظار: ' + (refund.reminder_waiting_on || ''),
        desc_en: 'Follow-up due ' + refund.reminder_due_at + ', waiting on: ' + (refund.reminder_waiting_on || '')
      }));
    }

    out.sort(function (a, b) { return String(b.sort_key).localeCompare(String(a.sort_key)); });
    return out;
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
    var requested = egp(f.requested_piastres);
    var approved = f.approved_piastres === null || f.approved_piastres === undefined ? null : egp(f.approved_piastres);
    var refunded = egp(f.actually_refunded_piastres);
    var remaining = egp(f.remaining_piastres);
    var transfers = (d.transfers || []).map(function (t) {
      return {
        id: 'TRF-' + (t.transfer_reference || String(t.transferred_at || '').slice(0, 10)),
        transfer_ref: t.transfer_reference || '—',
        date: stamp(t.transferred_at),
        method_ar: 'تحويل بنكي',
        method_en: 'Bank transfer',
        amount: egp(t.amount_piastres),
        recipient_details: (b.customer_phone || ''),
        recipient_name: b.customer_name || '',
        employee: 'الحسابات',
        customer_confirmed: Boolean(t.customer_confirmed_at)
      };
    });
    return {
      id: refund.reference,
      raw_id: refund.id,
      booking_id: b.reference || refund.booking_id,
      customer_id: b.customer_phone || '',
      customer_name_ar: b.customer_name || '',
      customer_name_en: b.customer_name || '',
      customer_phone: b.customer_phone || '',
      customer_email: b.customer_email || '',
      customer_national_id: '',
      company_id: company.id || '',
      company_name_ar: company.name_ar || '',
      company_name_en: company.name_en || company.name_ar || '',
      request_source: 'customer',
      source_ar: 'العميل',
      source_en: 'Customer',
      request_date: stamp(refund.created_at),
      last_updated: stamp(refund.updated_at || refund.created_at),
      refund_type: refund.refund_type,
      refund_type_ar: refund.refund_type === 'partial' ? 'استرداد جزئي' : 'استرداد كامل',
      refund_type_en: refund.refund_type === 'partial' ? 'Partial Refund' : 'Full Refund',
      status: status,
      raw_status: refund.status,
      status_ar: status,
      status_en: status,
      can_be_approved: Boolean(refund.can_be_approved),
      blocked_by_dispute: Boolean(refund.blocked_by_dispute),
      cancellation: cancel ? {
        id: cancel.id,
        date: stamp(cancel.created_at),
        reason_ar: cancel.reason,
        reason_en: cancel.reason,
        policy_type_ar: 'لا توجد غرامة إلغاء — الاسترداد بقيمة ما دفعه العميل',
        policy_type_en: 'No cancellation penalty — the refund is what the customer paid',
        deduction_fee: egp(f.policy_deduction_piastres),
        attachments: []
      } : null,
      booking: {
        program_ar: b.program_ar || '',
        program_en: b.program_en || b.program_ar || '',
        travelers_count: b.travelers_count || 0,
        total_price: egp(f.booking_total_piastres),
        room_type_ar: '',
        room_type_en: '',
        departure_date: b.departure_date || '',
        return_date: b.return_date || ''
      },
      financials: {
        booking_total: egp(f.booking_total_piastres),
        total_paid_records: egp(f.total_paid_piastres),
        eligible_approved_payments: egp(f.eligible_approved_piastres),
        pending_payments: egp(f.pending_payments_piastres),
        policy_deduction: egp(f.policy_deduction_piastres),
        previous_refunds: egp(f.previous_refunds_piastres),
        max_refundable_limit: egp(f.max_refundable_piastres),
        requested_amount: requested,
        approved_amount: approved,
        actually_refunded: refunded,
        remaining_to_refund: remaining,
        requested_exceeds_limit: Boolean(f.requested_exceeds_limit),
        adjustment: f.adjustment ? {
          original_amount: egp(f.adjustment.previous_amount_piastres),
          adjusted_amount: egp(f.adjustment.new_amount_piastres),
          reason_ar: f.adjustment.reason,
          reason_en: f.adjustment.reason,
          employee_ar: 'الإدارة',
          employee_en: 'Administrator',
          timestamp: stamp(f.adjustment.approved_at)
        } : null
      },
      transfers: transfers,
      customer_confirmation: {
        is_confirmed: Boolean(refund.customer_confirmed_at),
        confirmed_at: stamp(refund.customer_confirmed_at),
        miqat_confirmed_at: stamp(refund.transferred_at),
        miqat_confirmed_by: refund.transferred_at ? 'الحسابات' : null,
        channel: refund.customer_confirmed_at ? 'تأكيد مسجل على الطلب' : null
      },
      dispute: lastDispute ? {
        is_disputed: lastDispute.status === 'open',
        dispute_id: lastDispute.id,
        dispute_reason_ar: lastDispute.reason,
        dispute_reason_en: lastDispute.reason,
        status: lastDispute.status,
        resolution: lastDispute.resolution || null,
        opened_at: stamp(lastDispute.opened_at),
        resolved_at: stamp(lastDispute.resolved_at)
      } : null,
      automated_reminders: {
        is_active: Boolean(refund.reminder_due_at) && !refund.customer_confirmed_at,
        interval_hours: 24,
        reminders_sent_count: 0,
        last_sent: null,
        due_at: refund.reminder_due_at || null,
        waiting_on: refund.reminder_waiting_on || null
      },
      activity_log: buildActivityLog(d),
      internal_notes: (d.notes || []).map(function (n) {
        return { id: n.id, text: n.body, author_ar: n.author_name || '', author_en: n.author_name || '', timestamp: stamp(n.created_at) };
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
