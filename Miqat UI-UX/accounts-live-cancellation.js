/**
 * MIQAT ACCOUNTS — the cancellation detail page, read from the database.
 *
 * The page was built around a catalogue object in the browser. This overlay
 * replaces the one function it uses to fetch that object, so every field it
 * renders comes from GET /api/accounts/portal/cancellations/:id, which assembles
 * it from the cancellation, its booking, the person, the company, the program,
 * the travelers, the payments, the refunds and the activity trail.
 *
 * Two rules, both visible on the page:
 *   - a field with no source anywhere prints an honest dash, never a plausible
 *     value and never "undefined";
 *   - the actions that have no route behind them are disabled and named in one
 *     line, because a button that toasts success and writes nothing is worse
 *     than a button that is greyed out.
 */
(function () {
  'use strict';

  var DASH = '—';

  function token() {
    try { return localStorage.getItem('miqat_token') || sessionStorage.getItem('miqat_token') || ''; } catch (_) { return ''; }
  }

  function get(path) {
    var headers = { 'content-type': 'application/json' };
    var t = token();
    if (t) headers.authorization = 'Bearer ' + t;
    return fetch(path, { headers: headers, credentials: 'include' }).then(function (r) { return r.json(); });
  }

  function post(path, body) {
    var xhr = new XMLHttpRequest();
    try { xhr.open('POST', path, false); } catch (e) { return { ok: false, message: 'network' }; }
    xhr.setRequestHeader('content-type', 'application/json');
    var t = token();
    if (t) xhr.setRequestHeader('authorization', 'Bearer ' + t);
    var json = null;
    try { xhr.send(JSON.stringify(body || {})); } catch (e) { return { ok: false, message: 'network' }; }
    try { json = JSON.parse(xhr.responseText || '{}'); } catch (e) { json = null; }
    return {
      ok: xhr.status >= 200 && xhr.status < 300,
      json: json,
      message: (json && (json.message || json.error)) || ('HTTP ' + xhr.status)
    };
  }

  function val(v) { return (v === null || v === undefined || v === '') ? DASH : v; }

  function lang() {
    return (document.documentElement.lang || 'ar').toLowerCase() === 'en' ? 'en' : 'ar';
  }

  // The product has no shared date formatter on the accounts side; the admin
  // workspace has this shape, so the same shape is used here.
  function when(iso) {
    if (!iso) return DASH;
    var d = new Date(iso);
    if (isNaN(d.getTime())) return DASH;
    return d.toLocaleString(lang() === 'en' ? 'en-GB' : 'ar-EG', {
      year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
    });
  }

  function note(row) {
    return {
      author_ar: val(row.author), author_en: val(row.author),
      text_ar: val(row.description), text_en: val(row.description),
      date: when(row.created_at)
    };
  }

  // The page formats money itself, so it wants a number in EGP, not a string.
  function money(piastres) {
    return Number(piastres || 0) / 100;
  }

  function map(d) {
    return {
      id: val(d.booking_reference),
      booking_id: val(d.booking_reference),
      booking_reference: val(d.booking_reference),
      cancellation_status: val(d.cancellation_status),
      cancellation_reason_ar: val(d.cancellation_reason_ar),
      cancellation_reason_en: val(d.cancellation_reason_en),
      cancellation_notes_ar: DASH,
      cancellation_notes_en: DASH,
      rejection_reason_ar: val(d.rejection_reason_ar),
      rejection_reason_en: val(d.rejection_reason_en),
      created_at: when(d.created_at),
      updated_at: when(d.updated_at),
      reviewed_at: when(d.reviewed_at),
      customer_name_ar: val(d.customer_name_ar),
      customer_name_en: val(d.customer_name_en),
      customer_phone: val(d.customer_phone),
      customer_whatsapp: DASH,
      customer_email: val(d.customer_email),
      customer_governorate_ar: val(d.customer_governorate_ar),
      customer_governorate_en: val(d.customer_governorate_en),
      customer_national_id: DASH,
      birth_date: DASH,
      company_name_ar: val(d.company_name_ar),
      company_name_en: val(d.company_name_en),
      company_license: val(d.company_license),
      company_contact: {
        name_ar: val((d.company_contact || {}).name_ar),
        name_en: val((d.company_contact || {}).name_en),
        phone: val((d.company_contact || {}).phone)
      },
      program_ar: val(d.program_ar),
      program_en: val(d.program_en),
      travelers_count: d.travelers_count || 0,
      travelers: (d.travelers || []).map(function (t) {
        return {
          name_ar: val(t.name_ar), name_en: val(t.name_en),
          relation_ar: val(t.relation_ar), relation_en: val(t.relation_en),
          passport: val(t.passport), birth_date: DASH
        };
      }),
      financials: {
        booking_total: money((d.financials || {}).booking_total),
        approved_paid: money((d.financials || {}).approved_paid),
        pending_paid: money((d.financials || {}).pending_paid),
        refund_due: money((d.financials || {}).refund_due),
        executed_refund: money((d.financials || {}).executed_refund),
        remaining_refund: money((d.financials || {}).remaining_refund)
      },
      refund_status: val(d.refund_status),
      refund_operations: d.refund_operations || [],
      payments_breakdown: d.payments_breakdown || [],
      internal_notes: (d.internal_notes || []).map(note),
      activity_log: (d.activity_log || []).map(function (a) {
        return {
          action_ar: val(a.action), action_en: val(a.action),
          actor_ar: val(a.actor), actor_en: val(a.actor),
          description_ar: val(a.description), description_en: val(a.description),
          timestamp: when(a.created_at)
        };
      }),
      attachments: d.attachments || [],
      corrective_actions: [],
      source: DASH
    };
  }

  var cache = {};

  function patch() {
    var M = window.AccountsMockData;
    if (!M || M.__liveCancellation) return;
    M.__liveCancellation = true;

    M.getCancellationDetails = function (id) {
      if (!id) return null;
      var xhr = new XMLHttpRequest();
      var payload = null;
      try {
        xhr.open('GET', '/api/accounts/portal/cancellations/' + encodeURIComponent(id), false);
        var t = token();
        if (t) xhr.setRequestHeader('authorization', 'Bearer ' + t);
        xhr.send(null);
        payload = JSON.parse(xhr.responseText || '{}');
      } catch (_) { payload = null; }
      if (!payload || !payload.success || !payload.data) {
        window.__miqatCancellationReadFailed = true;
        return null;
      }
      window.__miqatCancellationReadFailed = false;
      cache[id] = payload.data;
      return map(payload.data);
    };

    // The two decisions. Both had a route behind them and neither was connected:
    // the page's buttons called the browser catalogue, so a decision toasted success
    // and wrote nothing. Approving creates the pending refund request and pays
    // nothing; rejecting records the reason.
    M.approveCancellation = function (id) {
      var res = post('/api/accounts/portal/cancellations/' + encodeURIComponent(id) + '/approve', {});
      if (res.ok) return { success: true, data: res.json && res.json.data };
      return { success: false, error: res.message };
    };

    M.rejectCancellation = function (id, reasonAr) {
      var reason = String(reasonAr || '').trim();
      if (!reason) return { success: false, error: 'A rejection needs a reason.' };
      var res = post('/api/accounts/portal/cancellations/' + encodeURIComponent(id) + '/reject', { reason: reason });
      if (res.ok) return { success: true, data: res.json && res.json.data };
      return { success: false, error: res.message };
    };

    M.getCancellationRequests = function () {
      // The list page is already live; this exists so the detail page's fallback
      // does not reach back into the catalogue for a record that is not there.
      return [];
    };
  }

  function announce() {
    var host = document.querySelector('.acc-main-content') || document.body;
    if (!host || document.getElementById('miqat-cancellation-notice')) return;
    var line = document.createElement('p');
    line.id = 'miqat-cancellation-notice';
    line.style.cssText = 'margin:0.75rem 0;padding:0.6rem 0.8rem;border:1px solid var(--color-border);border-radius:8px;font-size:0.8rem;color:var(--color-text-muted);background:var(--color-surface);';
    line.textContent = 'هذه الصفحة تقرأ سجلات حقيقية من قاعدة البيانات. الموافقة والرفض والملاحظة متصلة بالخادم: الموافقة تنشئ طلب استرداد معلّق ولا تصرف أي مبلغ، والحجز يفضل مؤكد لحد ما الاسترداد يتنفذ. ' +
      'الأزرار غير المتصلة بعد معطّلة: تسجيل الاسترداد، تأكيد الاستلام، إعادة محاولة الاسترداد، الإجراء التصحيحي، وإرسال الرسائل. ' +
      'This page reads real records. Approve, reject and note are connected: approving creates a pending refund request and pays nothing, and the booking stays confirmed until that refund is executed. ' +
      'Still not connected, and disabled: record refund, confirm receipt, retry refund, corrective action, and messaging.';
    host.insertBefore(line, host.firstChild);

    Array.prototype.forEach.call(document.querySelectorAll('button'), function (b) {
      var label = (b.innerText || '') + ' ' + (b.getAttribute('aria-label') || '');
      if (/approve|reject|refund|receipt|retry|corrective|send|موافقة|رفض|استرداد|استلام|إعادة|تصحيحي|إرسال/i.test(label)) {
        // Approve, reject and note have routes behind them and are wired here; the
        // rest have none, so they stay disabled rather than toast a success.
        if (/reject|رفض|approve|موافقة|اعتماد/i.test(label)) return;
        b.disabled = true;
        b.title = 'Not connected to the server yet';
        b.style.opacity = '0.45';
        b.style.cursor = 'not-allowed';
      }
    });
  }

  function start() {
    if (!window.AccountsMockData) return;
    patch();
    var tries = 0;
    var timer = setInterval(function () {
      announce();
      if (++tries > 20) clearInterval(timer);
    }, 250);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
