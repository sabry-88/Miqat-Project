/**
 * MIQAT - CLIENT PORTAL DATA LAYER
 *
 * Every number on this page comes from /api/client/*, which is scoped to the
 * logged-in customer. Nothing here reads localStorage or a mock file.
 *
 * Money arrives in integer piastres and is only divided by 100 for display.
 */
(function () {
  'use strict';

  const listEl = document.getElementById('clientBookingsList');
  const summaryEl = document.getElementById('clientSummaryLine');
  const emptyEl = document.getElementById('clientBookingsEmpty');
  const errorEl = document.getElementById('clientBookingsError');
  if (!listEl) return;

  const EGP = (piastres) => {
    const value = (Number(piastres) || 0) / 100;
    return value.toLocaleString('ar-EG', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ج.م';
  };

  const STATUS_LABELS = {
    reserved: 'محجوز',
    pending_company: 'بانتظار موافقة الشركة',
    contract_pending: 'بانتظار توقيع العقد',
    contract_signed: 'تم توقيع العقد',
    travelling: 'جاري السفر',
    confirmed: 'مؤكد',
    in_progress: 'جاري التنفيذ',
    completed: 'مكتمل',
    cancelled: 'ملغي',
    refunded: 'مسترد'
  };

  const PLAN_LABELS = {
    full: 'سداد كامل',
    deposit_balance: 'دفعة مقدمة والباقي لاحقاً',
    deposit_installments: 'دفعة مقدمة + أقساط'
  };

  const KIND_LABELS = { deposit: 'دفعة مقدمة', balance: 'الباقي', installment: 'قسط' };

  const API_BASE_URL = (function () {
    // Same origin whenever the app serves the page, whatever port it
    // listens on. Only a page opened from disk needs the local address.
    if (typeof window === 'undefined' || !window.location) return 'http://127.0.0.1:4173';
    if (window.location.protocol === 'file:') return 'http://127.0.0.1:4173';
    return '';
  })();

  function token() {
    try {
      return localStorage.getItem('miqat_token') || sessionStorage.getItem('miqat_token') || '';
    } catch (_) { return ''; }
  }

  async function api(path, options) {
    const headers = { 'content-type': 'application/json' };
    const t = token();
    if (t) headers.authorization = 'Bearer ' + t;
    const res = await fetch(API_BASE_URL + path, Object.assign({ headers, credentials: 'include' }, options || {}));
    let body = null;
    try { body = await res.json(); } catch (_) {}
    return { status: res.status, body: body || {} };
  }

  function bookingCard(booking) {
    const scheduleRows = (booking.schedule || []).map((row) => `
      <tr>
        <td>${KIND_LABELS[row.kind] || row.kind}</td>
        <td>${row.due_date}</td>
        <td class="font-numeric">${EGP(row.amount_piastres)}</td>
        <td class="font-numeric">${EGP(row.paid_piastres)}</td>
        <td>${row.status === 'paid' ? 'مسدد' : 'غير مسدد'}</td>
      </tr>`).join('');

    const paymentRows = (booking.payments || []).map((p) => `
      <tr>
        <td>${p.reference}</td>
        <td>${p.method_label_ar || p.method}</td>
        <td class="font-numeric">${EGP(p.amount_piastres)}</td>
        <td class="font-numeric">${EGP(p.gateway_fee_piastres)}</td>
        <td class="font-numeric">${EGP(p.total_charged_piastres)}</td>
        <td>${p.status}</td>
      </tr>`).join('');

    const cancellation = booking.cancellation
      ? `<div class="client-booking-note">طلب إلغاء: ${booking.cancellation.status === 'requested' ? 'بانتظار موافقة الإدارة' : booking.cancellation.status}</div>`
      : '';

    const canCancel = ['reserved', 'confirmed', 'in_progress'].includes(booking.status) && !booking.cancellation;

    return `
      <article class="client-booking-card" data-booking-id="${booking.id}">
        <header class="client-booking-head">
          <strong>${booking.program ? (booking.program.title_ar || booking.program.title_en) : ''}</strong>
          <span class="client-booking-ref">${booking.reference}</span>
          <span class="client-booking-status">${STATUS_LABELS[booking.status] || booking.status}</span>
        </header>
        <div class="client-booking-facts">
          <span>الشركة: ${booking.company ? (booking.company.name_ar || booking.company.name_en) : '—'}</span>
          <span>المسافرون: ${booking.travelers_count}</span>
          <span>خطة السداد: ${PLAN_LABELS[booking.plan.type] || booking.plan.type}</span>
          <span>قيمة الباقة: ${EGP(booking.snapshot.booking_value_piastres)}</span>
          <span>المدفوع: ${EGP(booking.paid_piastres)}</span>
          <span>المتبقي: ${EGP(booking.remaining_piastres)}</span>
        </div>
        <table class="client-booking-table">
          <thead><tr><th>البند</th><th>تاريخ الاستحقاق</th><th>المبلغ</th><th>المسدد</th><th>الحالة</th></tr></thead>
          <tbody>${scheduleRows}</tbody>
        </table>
        ${paymentRows ? `<table class="client-booking-table">
          <thead><tr><th>المرجع</th><th>الوسيلة</th><th>المبلغ</th><th>رسوم البوابة</th><th>الإجمالي المخصوم</th><th>الحالة</th></tr></thead>
          <tbody>${paymentRows}</tbody>
        </table>` : ''}
        <p class="client-booking-note">رسوم بوابة الدفع تُحمّل على العميل وتظهر كبند مستقل، ولا تُضاف إلى قيمة الباقة.</p>
        ${cancellation}
        <div class="client-contract-slot" data-contract-slot="${booking.id}"></div>
        ${canCancel ? `<button type="button" class="btn btn-outline client-cancel-btn" data-booking-id="${booking.id}">طلب إلغاء (يُراجع من الإدارة)</button>` : ''}
      </article>`;
  }

  /**
   * The contract of one booking. One contract per booking (decision 4), signed
   * either by an uploaded scan at the office or here in the app.
   */
  const CONTRACT_STATUS = {
    draft: 'مسودة (لم يُرسل بعد)',
    sent: 'بانتظار توقيعك',
    signed: 'موقّع',
    cancelled: 'ملغي'
  };

  function contractDate(iso) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso || '').slice(0, 10);
    return d.toLocaleDateString('ar-EG', { year: 'numeric', month: 'long', day: 'numeric' });
  }

  function contractBlock(contract) {
    const signed = contract.status === 'signed';
    const method = contract.signature_method === 'electronic'
      ? 'توقيع إلكتروني داخل التطبيق'
      : (contract.signature_method === 'scanned_upload' ? 'نسخة موقعة مرفوعة' : '—');
    const price = contract.terms && contract.terms.price_egp != null
      ? `<span>قيمة العقد: ${EGP(contract.terms.price_egp * 100)}</span>` : '';
    const travelers = (contract.travelers || []).map((t) => t.full_name).join('، ');
    const versions = (contract.versions || []).length;
    const signForm = (!signed && contract.status !== 'cancelled')
      ? `<div class="client-contract-sign">
           <label>اكتب اسمك الكامل للتوقيع
             <input type="text" class="client-contract-name" data-contract-name="${contract.id}" autocomplete="name">
           </label>
           <label class="client-contract-accept">
             <input type="checkbox" data-contract-terms="${contract.id}">
             أوافق على شروط العقد وأقرّ بصحتها.
           </label>
           <button type="button" class="btn btn-primary" data-contract-sign="${contract.id}">توقيع العقد إلكترونياً</button>
           <p class="client-error" data-contract-error="${contract.id}" style="display:none;"></p>
           <span class="client-contract-hint">أو وقّع النسخة المطبوعة وارفعها للإدارة.</span>
         </div>`
      : '';
    return `
      <div class="client-contract">
        <div class="client-contract-head">
          <strong>عقد الرحلة ${contract.contract_number}</strong>
          <span class="client-contract-status${signed ? ' is-signed' : ''}">${CONTRACT_STATUS[contract.status] || contract.status}</span>
        </div>
        <div class="client-booking-facts">
          ${price}
          <span>طريقة التوقيع: ${method}</span>
          ${travelers ? `<span>الأسماء على العقد: ${travelers}</span>` : ''}
          ${signed && contract.signed_at ? `<span>تاريخ التوقيع: ${contractDate(contract.signed_at)}</span>` : ''}
          <span>الإصدارات: ${versions}</span>
        </div>
        ${signForm}
      </div>`;
  }

  async function fillContracts() {
    const slots = Array.from(listEl.querySelectorAll('[data-contract-slot]'));
    await Promise.all(slots.map(async (slot) => {
      const bookingId = slot.getAttribute('data-contract-slot');
      const res = await api('/api/client/bookings/' + encodeURIComponent(bookingId) + '/contract');
      if (res.status === 200 && res.body.success && res.body.data) {
        slot.innerHTML = contractBlock(res.body.data);
      } else if (res.status === 404) {
        slot.innerHTML = '<div class="client-booking-note">لا يوجد عقد لهذا الحجز بعد.</div>';
      }
    }));
  }

  listEl.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-contract-sign]');
    if (!btn) return;
    const contractId = btn.getAttribute('data-contract-sign');
    const nameInput = listEl.querySelector('[data-contract-name="' + contractId + '"]');
    const termsBox = listEl.querySelector('[data-contract-terms="' + contractId + '"]');
    const name = nameInput ? nameInput.value.trim() : '';
    // The refusal belongs where the person pressed, not in the section error line far above
    // the list: a message they have to scroll up to find reads as nothing happening at all.
    const inlineEl = listEl.querySelector('[data-contract-error="' + contractId + '"]');
    const say = (msg) => {
      if (inlineEl) {
        inlineEl.style.display = 'block';
        inlineEl.textContent = msg;
        inlineEl.scrollIntoView({ block: 'center' });
      } else if (errorEl) {
        errorEl.style.display = 'block';
        errorEl.textContent = msg;
        errorEl.scrollIntoView({ block: 'center' });
      }
    };
    if (!name) {
      say('اكتب اسمك الكامل قبل التوقيع.');
      return;
    }
    if (!termsBox || !termsBox.checked) {
      say('يجب الموافقة على شروط العقد قبل التوقيع.');
      return;
    }
    if (inlineEl) { inlineEl.style.display = 'none'; inlineEl.textContent = ''; }
    btn.disabled = true;
    const res = await api('/api/client/contracts/' + encodeURIComponent(contractId) + '/sign', {
      method: 'POST',
      body: JSON.stringify({ signature_name: name, terms_accepted: true })
    });
    if (res.status === 200 && res.body.success) {
      if (errorEl) errorEl.style.display = 'none';
      await load();
    } else {
      btn.disabled = false;
      say((res.body && (res.body.error || res.body.code)) || 'تعذر توقيع العقد.');
    }
  });

  // ---------------------------------------------------------------- notices
  const notifListEl = document.getElementById('clientNotificationsList');
  const notifSummaryEl = document.getElementById('clientNotifSummary');
  const notifEmptyEl = document.getElementById('clientNotificationsEmpty');
  const notifReadAllEl = document.getElementById('clientNotifReadAll');

  const NOTIF_PRIORITY = { urgent: 'عاجل', high: 'مهم', normal: 'عادي', low: 'منخفض' };

  function notifItem(n) {
    const when = contractDate(n.created_at);
    return `<li class="client-notif${n.is_read ? ' is-read' : ''}" data-notif-id="${n.id}">
      <div class="client-notif-head">
        <strong>${n.title_ar || ''}</strong>
        <span class="client-notif-when">${when}</span>
      </div>
      ${n.body_ar ? `<div class="client-notif-body">${n.body_ar}</div>` : ''}
      <div class="client-notif-foot">
        <span class="client-notif-priority">${NOTIF_PRIORITY[n.priority] || ''}</span>
        ${n.requires_action ? '<span class="client-notif-action">يحتاج إجراء منك</span>' : ''}
        ${n.action_url ? `<a class="client-notif-link" href="${n.action_url}">فتح</a>` : ''}
        ${n.is_read ? '' : `<button type="button" class="client-notif-read" data-notif-read="${n.id}">تعليم كمقروء</button>`}
      </div>
    </li>`;
  }

  async function loadNotifications() {
    if (!notifListEl) return;
    const res = await api('/api/client/notifications');
    if (res.status !== 200 || !res.body.success) return;
    const items = res.body.data || [];
    const unread = res.body.summary ? res.body.summary.unread : items.filter((n) => !n.is_read).length;
    if (notifSummaryEl) notifSummaryEl.textContent = unread ? `${unread} تنبيه غير مقروء من ${items.length}` : `لا يوجد غير مقروء من ${items.length}`;
    if (notifEmptyEl) notifEmptyEl.style.display = items.length ? 'none' : 'block';
    notifListEl.innerHTML = items.map(notifItem).join('');
    if (notifReadAllEl) notifReadAllEl.style.display = unread ? '' : 'none';
  }

  if (notifListEl) {
    notifListEl.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-notif-read]');
      if (!btn) return;
      btn.disabled = true;
      await api('/api/client/notifications/' + encodeURIComponent(btn.getAttribute('data-notif-read')) + '/read', { method: 'POST' });
      await loadNotifications();
    });
  }

  if (notifReadAllEl) {
    notifReadAllEl.addEventListener('click', async () => {
      notifReadAllEl.disabled = true;
      await api('/api/client/notifications/read-all', { method: 'POST' });
      notifReadAllEl.disabled = false;
      await loadNotifications();
    });
  }

  async function load() {
    if (errorEl) errorEl.style.display = 'none';
    const res = await api('/api/client/bookings');
    if (res.status === 401 || res.status === 403) {
      if (emptyEl) { emptyEl.style.display = 'block'; emptyEl.textContent = 'سجّل الدخول لعرض حجوزاتك.'; }
      return;
    }
    if (res.status !== 200 || !res.body.success) {
      if (errorEl) { errorEl.style.display = 'block'; errorEl.textContent = 'تعذر تحميل الحجوزات.'; }
      return;
    }
    const bookings = res.body.data || [];
    if (!bookings.length) {
      if (emptyEl) { emptyEl.style.display = 'block'; emptyEl.textContent = 'لا توجد حجوزات بعد.'; }
      listEl.innerHTML = '';
      return;
    }
    if (emptyEl) emptyEl.style.display = 'none';
    listEl.innerHTML = bookings.map(bookingCard).join('');
    await fillContracts();

    const summary = await api('/api/client/summary');
    if (summaryEl && summary.status === 200 && summary.body.success) {
      const s = summary.body.data;
      summaryEl.textContent = `إجمالي المدفوع ${EGP(s.paid_piastres)} — المتبقي ${EGP(s.outstanding_piastres)} — رسوم البوابة المدفوعة ${EGP(s.gateway_fees_piastres)}`;
    }
  }

  listEl.addEventListener('click', async (e) => {
    const btn = e.target.closest('.client-cancel-btn');
    if (!btn) return;
    const bookingId = btn.getAttribute('data-booking-id');
    const reason = window.prompt('سبب طلب الإلغاء (اختياري):') || '';
    btn.disabled = true;
    const res = await api('/api/client/bookings/' + encodeURIComponent(bookingId) + '/cancel', {
      method: 'POST',
      body: JSON.stringify({ reason })
    });
    if (res.status === 200 && res.body.success) {
      await load();
    } else {
      btn.disabled = false;
      if (errorEl) { errorEl.style.display = 'block'; errorEl.textContent = (res.body && res.body.error) || 'تعذر إنشاء طلب الإلغاء.'; }
    }
  });

  load();
  loadNotifications();
})();

/* ==========================================================================
   A complaint filed by the customer, from the account page.
   The submitter is the session, so this form cannot choose whose name it files
   under and cannot name a responsible company: that decision is the desk's and
   is written at closure. Nothing here keeps a copy; each send posts to
   /api/complaints and the list is re-read from /api/complaints/my.
   ========================================================================== */
(function () {
  'use strict';

  var STATUS = { new: 'جديدة', under_review: 'قيد المراجعة', resolved: 'مسوّاة', rejected: 'مرفوضة' };
  var CATEGORY = { service: 'خدمة', payment: 'دفع', delay: 'تأخير', conduct: 'سلوك', other: 'أخرى' };

  function el(id) { return document.getElementById(id); }

  function draw(rows) {
    var list = el('clientComplaintsList');
    var empty = el('clientComplaintsEmpty');
    if (!list) return;
    if (!rows.length) {
      list.innerHTML = '';
      if (empty) empty.style.display = 'block';
      return;
    }
    if (empty) empty.style.display = 'none';
    list.innerHTML = rows.map(function (r) {
      // The stamp is stored in UTC; the reader's own day is what they filed on,
      // so it is formatted in their timezone rather than sliced off the string.
      var day = '';
      if (r.created_at) {
        var dt = new Date(r.created_at);
        day = isNaN(dt.getTime()) ? String(r.created_at).slice(0, 10) : dt.toLocaleDateString('ar-EG', { year: 'numeric', month: 'long', day: 'numeric' });
      }
      return '<div class="client-booking-card" style="padding:0.75rem;">' +
        '<div style="display:flex;justify-content:space-between;gap:0.5rem;flex-wrap:wrap;">' +
          '<strong>' + (r.reference || '') + '</strong>' +
          '<span class="badge">' + (STATUS[r.status] || r.status || '') + '</span>' +
        '</div>' +
        '<div style="font-size:0.85rem;opacity:0.8;">' + (CATEGORY[r.category] || r.category || '') + ' • ' + day + '</div>' +
        (r.details ? '<p style="margin:0.35rem 0 0;font-size:0.85rem;">' + String(r.details).slice(0, 200) + '</p>' : '') +
      '</div>';
    }).join('');
  }

  async function load() {
    var err = el('clientComplaintsError');
    try {
      var res = await fetch('/api/complaints/my', { credentials: 'same-origin', headers: { 'Content-Type': 'application/json' } });
      var data = await res.json().catch(function () { return {}; });
      if (!res.ok) throw new Error((data && (data.message || data.error)) || ('HTTP ' + res.status));
      draw((data && data.data) || []);
    } catch (e) {
      if (err) { err.textContent = 'تعذّر قراءة الشكاوى: ' + (e.message || 'REQUEST_FAILED'); err.style.display = 'block'; }
    }
  }

  function init() {
    var send = el('clientComplaintSend');
    if (!send) return;
    send.addEventListener('click', async function () {
      var err = el('clientComplaintsError');
      var details = (el('clientComplaintDetails') || {}).value || '';
      if (err) err.style.display = 'none';
      if (!details.trim()) { if (err) { err.textContent = 'اكتب ما حدث قبل الإرسال.'; err.style.display = 'block'; } return; }
      send.disabled = true;
      try {
        var res = await fetch('/api/complaints', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            topic: (el('clientComplaintTopic') || {}).value,
            category: (el('clientComplaintCategory') || {}).value,
            details: details
          })
        });
        var data = await res.json().catch(function () { return {}; });
        if (!res.ok) throw new Error((data && (data.message || data.error)) || ('HTTP ' + res.status));
        if (el('clientComplaintDetails')) el('clientComplaintDetails').value = '';
        await load();
      } catch (e) {
        if (err) { err.textContent = 'لم تُسجّل الشكوى: ' + (e.message || 'REQUEST_FAILED'); err.style.display = 'block'; }
      } finally {
        send.disabled = false;
      }
    });
    load();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
