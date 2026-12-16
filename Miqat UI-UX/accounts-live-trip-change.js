/**
 * MIQAT ACCOUNTS — the program and trip change page, read from the database.
 *
 * The page was built around a catalogue object. This overlay replaces the one
 * function it uses to fetch that object, so the record it renders comes from
 * GET /api/accounts/portal/trip-changes/:id, which reads internal_requests of
 * kind program_change or trip_change, the change carried in its payload, the
 * company, the booking, the payments on that booking and the request's trail.
 *
 * A field with no source prints a dash. The actions with no route behind them
 * are disabled and named in one line, because a button that reports success and
 * writes nothing is worse than a button that is greyed out.
 */
(function () {
  'use strict';

  var DASH = '—';

  function token() {
    try { return localStorage.getItem('miqat_token') || sessionStorage.getItem('miqat_token') || ''; } catch (_) { return ''; }
  }

  function lang() {
    return (document.documentElement.lang || 'ar').toLowerCase() === 'en' ? 'en' : 'ar';
  }

  function when(iso) {
    if (!iso) return DASH;
    var d = new Date(iso);
    if (isNaN(d.getTime())) return DASH;
    return d.toLocaleString(lang() === 'en' ? 'en-GB' : 'ar-EG', {
      year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
    });
  }

  function val(v) { return (v === null || v === undefined || v === '') ? DASH : v; }

  // A payload date may be a plain calendar day. Print it as a day, not as 2027-01-10.
  function day(v) {
    if (!v) return DASH;
    var d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(v) ? v + 'T00:00:00' : v);
    if (isNaN(d.getTime())) return DASH;
    return d.toLocaleDateString(lang() === 'en' ? 'en-GB' : 'ar-EG', { year: 'numeric', month: 'short', day: 'numeric' });
  }

  function program(o) {
    o = o || {};
    return {
      name_ar: val(o.name_ar), name_en: val(o.name_en),
      type_ar: val(o.type_ar), type_en: val(o.type_en),
      travel_date: day(o.travel_date), return_date: day(o.return_date),
      total_price: Number(o.total_price || 0),
      hotel_ar: val(o.hotel_ar), hotel_en: val(o.hotel_en),
      travelers_count: val(o.travelers_count),
      airline_ar: val(o.airline_ar), airline_en: val(o.airline_en),
      modification_reason_ar: val(o.modification_reason_ar), modification_reason_en: val(o.modification_reason_en)
    };
  }
  function egp(piastres) { return Number(piastres || 0) / 100; }

  var STATUS = { open: 'new', in_progress: 'in_progress', answered: 'in_progress', closed: 'completed', cancelled: 'completed', overdue: 'in_progress' };

  function map(d) {
    var p = d.payload || {};
    var orig = program(p.original_program);
    var next = program(p.new_program);
    var payments = d.payments || [];

    // Payments on the booking dated before the change are what was already paid;
    // the ones dated from the change onward are what the change added. Both come
    // from the payment rows, so a booking with no earlier payment reads 0, not blank.
    var changedAt = d.created_at ? Date.parse(d.created_at) : 0;
    var before = payments.filter(function (x) { return Date.parse(x.created_at) < changedAt; });
    var fromChange = payments.filter(function (x) { return Date.parse(x.created_at) >= changedAt; });
    var paidOf = function (rows) { return rows.filter(function (x) { return x.status === 'paid'; }).reduce(function (n, x) { return n + egp(x.amount_piastres); }, 0); };
    var originalDeposit = paidOf(before);
    var paidApproved = paidOf(fromChange);
    var pending = fromChange.filter(function (x) { return x.status !== 'paid'; }).reduce(function (n, x) { return n + egp(x.amount_piastres); }, 0);
    var newPrice = Number(next.total_price || 0);
    var totalApproved = originalDeposit + paidApproved;
    var remaining = Math.max(0, newPrice - totalApproved);

    var additional = payments.map(function (x) {
      var approved = x.status === 'paid';
      return {
        id: x.reference,
        raw_id: x.id,
        date: when(x.created_at),
        amount: egp(x.amount_piastres),
        payment_method_ar: x.method,
        payment_method_en: x.method,
        receipt_ref: val(x.reference),
        recorded_by_ar: DASH,
        recorded_by_en: DASH,
        review_status: approved ? 'approved' : 'pending',
        reviewer_ar: DASH,
        reviewer_en: DASH,
        reviewed_at: DASH
      };
    });

    var status = STATUS[d.status] || 'new';
    var paymentStatus = payments.length === 0 ? 'unpaid'
      : (pending > 0 ? 'partially_paid' : 'paid_full');

    return {
      id: val(d.reference),
      reference: val(d.reference),
      request_status: status,
      payment_status: paymentStatus,
      created_at: when(d.created_at),
      timestamp_iso: d.created_at,
      updated_at: when(d.updated_at),
      company_id: val(d.company.id),
      company_name_ar: val(d.company.name_ar),
      company_name_en: val(d.company.name_en),
      company_license: val(d.company.license),
      company_employee: {
        name_ar: val(d.company.responsible_person),
        name_en: val(d.company.responsible_person),
        phone: val(d.company.phone),
        whatsapp: DASH,
        ref: DASH
      },
      booking_id: val(d.booking.reference),
      customer_id: val(d.booking.id),
      customer_name_ar: val(d.booking.customer_name),
      customer_name_en: val(d.booking.customer_name),
      customer_phone: val(d.booking.customer_phone),
      customer_whatsapp: DASH,
      passport_or_id: DASH,
      relation_ar: DASH,
      relation_en: DASH,
      original_program: orig,
      new_program: next,
      original_deposit: originalDeposit,
      additional_payments: additional,
      financials: {
        originalDeposit: originalDeposit,
        approvedAdditional: paidApproved,
        totalApprovedPaid: totalApproved,
        pendingAdditional: pending,
        newPrice: newPrice,
        remainingAmount: remaining,
        progressPct: newPrice ? Math.round((totalApproved / newPrice) * 1000) / 10 : 0
      },
      internal_notes: [],
      sla: {
        is_overdue: d.sla_due_at ? Date.parse(d.sla_due_at) < Date.now() && d.status !== 'closed' : false,
        remaining_minutes: d.sla_due_at ? Math.round((Date.parse(d.sla_due_at) - Date.now()) / 60000) : null,
        due_set: Boolean(d.sla_due_at)
      },
      conversation: { is_closed: d.status === 'closed', messages: [] },
      // The event key is our own vocabulary, not a sentence: the title is what the
      // record says happened, and a row that recorded no sentence gets a dash.
      activity_log: (d.activity || []).map(function (a) {
        return {
          date: when(a.created_at),
          title_ar: val(a.description), title_en: val(a.description),
          desc_ar: DASH, desc_en: DASH,
          actor_ar: val(a.actor), actor_en: val(a.actor)
        };
      }),
      status_history: (d.history || []).map(function (h) {
        return { from: h.from_status, to: h.to_status, note: h.note, date: when(h.created_at) };
      })
    };
  }

  function patch() {
    var M = window.AccountsMockData;
    if (!M || M.__liveTripChange) return;
    M.__liveTripChange = true;

    M.getModificationDetails = function (id) {
      if (!id) return null;
      var xhr = new XMLHttpRequest();
      var payload = null;
      try {
        xhr.open('GET', '/api/accounts/portal/change-requests/' + encodeURIComponent(id), false);
        var t = token();
        if (t) xhr.setRequestHeader('authorization', 'Bearer ' + t);
        xhr.send(null);
        payload = JSON.parse(xhr.responseText || '{}');
      } catch (_) { payload = null; }
      if (!payload || !payload.success || !payload.data) {
        // A record the server does not have (404) and a read that failed are two
        // different answers, and the page says which one it got.
        window.__miqatTripChangeMissing = xhr.status === 404;
        window.__miqatTripChangeReadFailed = !window.__miqatTripChangeMissing;
        return null;
      }
      window.__miqatTripChangeReadFailed = false;
      window.__miqatTripChangeMissing = false;
      return map(payload.data);
    };
  }

  function announce() {
    var host = document.querySelector('.acc-main-content') || document.body;
    if (!host || document.getElementById('miqat-trip-change-notice')) return;
    var line = document.createElement('p');
    line.id = 'miqat-trip-change-notice';
    line.style.cssText = 'margin:0.75rem 0;padding:0.6rem 0.8rem;border:1px solid var(--color-border);border-radius:8px;font-size:0.8rem;color:var(--color-text-muted);background:var(--color-surface);';
    // The page speaks one language. This banner used to print an English
    // sentence under the Arabic one on an Arabic screen.
    line.textContent = (function () {
      var l = 'ar';
      try { l = localStorage.getItem('miqat_lang') === 'en' ? 'en' : 'ar'; } catch (e) { l = 'ar'; }
      return l === 'en'
        ? 'This page reads real records from the database. The actions not connected yet are disabled: recording an additional payment, messaging, and changing the request status.'
        : 'هذه الصفحة تقرأ سجلات حقيقية من قاعدة البيانات. الأزرار غير المتصلة بعد معطّلة: تسجيل دفعة إضافية، إرسال الرسائل، وتغيير حالة الطلب.';
    })();
    host.insertBefore(line, host.firstChild);

    // The actions with no route behind them, by the id the page gives each one.
    // The section headers are buttons too, so nothing here is matched by its text.
    ['btn-start-processing', 'btn-mark-completed', 'btn-confirm-complete',
      'btn-add-mock-payment', 'btn-send-chat-msg',
      'btn-save-internal-note'].forEach(function (id) {
      var b = document.getElementById(id);
      if (b) { b.disabled = true; b.title = 'Not connected to the server yet'; b.style.opacity = '0.45'; b.style.cursor = 'not-allowed'; }
    });
  }

  // Two sections rebuild their own header when a record loads, which drops the
  // click listener the page bound at startup, so those two sections could not be
  // opened at all. One delegated handler on the container owns the toggle.
  function bindTabs() {
    var host = document.getElementById('collapsible-tabs-container');
    if (!host || host.__miqatTabsBound) return;
    host.__miqatTabsBound = true;
    host.addEventListener('click', function (ev) {
      var header = ev.target && ev.target.closest ? ev.target.closest('.acc-tab-header') : null;
      if (!header || !host.contains(header)) return;
      var tab = header.closest('.acc-collapsible-tab');
      if (!tab) return;
      ev.preventDefault();
      ev.stopPropagation();
      var wasOpen = tab.classList.contains('is-open');
      Array.prototype.forEach.call(host.querySelectorAll('.acc-collapsible-tab'), function (t) {
        t.classList.remove('is-open');
        var b = t.querySelector('.acc-tab-header');
        if (b) b.setAttribute('aria-expanded', 'false');
      });
      if (!wasOpen) {
        tab.classList.add('is-open');
        header.setAttribute('aria-expanded', 'true');
      }
    }, true);
  }

  // Approving an additional payment goes through the accounts desk's own route,
  // the one that already verifies a payment: POST /api/accounts/portal/payments/:id/approve.
  // The modal closes only after the server answers success, and the page then
  // re-reads the record from the server instead of trusting the click.
  function bindApprovePayment() {
    if (document.__miqatApprovePaymentBound) return;
    document.__miqatApprovePaymentBound = true;
    var pendingRef = null;
    function lang() {
      try { return localStorage.getItem('miqat_lang') === 'en' ? 'en' : 'ar'; } catch (e) { return 'ar'; }
    }
    document.addEventListener('click', function (ev) {
      var t = ev.target;
      if (!t || !t.closest) return;
      var opener = t.closest('.btn-approve-payment');
      if (opener) { pendingRef = opener.getAttribute('data-payment-id'); return; }
      var confirm = t.closest('#btn-confirm-approve-payment');
      if (!confirm || !pendingRef) return;
      var box = document.getElementById('approve-payment-details-box');
      confirm.disabled = true;
      var headers = { 'Content-Type': 'application/json' };
      var tok = token();
      if (tok) headers.Authorization = 'Bearer ' + tok;
      fetch('/api/accounts/portal/payments/' + encodeURIComponent(pendingRef) + '/approve', {
        method: 'POST', headers: headers, body: '{}'
      }).then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      }).then(function (payload) {
        if (!payload || payload.success !== true) throw new Error((payload && payload.error) || 'refused');
        window.location.reload();
      }).catch(function (err) {
        confirm.disabled = false;
        if (box) {
          box.textContent = lang() === 'en'
            ? 'The payment was not approved: ' + err.message
            : 'لم يُعتمد السداد: ' + err.message;
        }
      });
    }, true);
  }

  function start() {
    if (!window.AccountsMockData) return;
    patch();
    bindTabs();
    bindApprovePayment();
    var tries = 0;
    var timer = setInterval(function () {
      announce();
      if (++tries > 20) clearInterval(timer);
    }, 250);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
