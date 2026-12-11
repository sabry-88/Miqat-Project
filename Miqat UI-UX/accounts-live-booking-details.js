/**
 * MIQAT — ACCOUNTS BOOKING DETAILS, LIVE
 *
 * The booking page used to read one prototype booking out of
 * accounts-mock-data.js. It now reads the booking the database holds, through
 * GET /api/accounts/portal/bookings/:id, and writes its notes back:
 *
 *   internal note on the booking -> POST /api/accounts/portal/bookings/:id/notes
 *   comment on a payment         -> POST /api/accounts/portal/payments/:id/comments
 *   approving a payment          -> POST /api/accounts/portal/payments/:id/approve
 *                                   (the same act as verifying it from the queue)
 *
 * Two fields on the page have no column behind them: the tourism company's own
 * booking number and the program's season. They read «—» and the note at the
 * top of the page says they are not recorded, rather than showing a value.
 */
(function () {
  'use strict';

  var MOCK = window.AccountsMockData;
  if (!MOCK) return;

  function lang() {
    try { return localStorage.getItem('miqat_lang') === 'en' ? 'en' : 'ar'; } catch (e) { return 'ar'; }
  }

  function authToken() {
    try { return localStorage.getItem('miqat_token'); } catch (e) { return null; }
  }

  function request(method, path, body) {
    var xhr = new XMLHttpRequest();
    try { xhr.open(method, path, false); } catch (e) { return { ok: false, json: null }; }
    xhr.setRequestHeader('Accept', 'application/json');
    var token = authToken();
    if (token) xhr.setRequestHeader('Authorization', 'Bearer ' + token);
    var payload = null;
    if (body !== undefined && body !== null) {
      xhr.setRequestHeader('Content-Type', 'application/json');
      payload = JSON.stringify(body);
    }
    try { xhr.send(payload); } catch (e) { return { ok: false, json: null }; }
    var json = null;
    try { json = JSON.parse(xhr.responseText); } catch (e) { json = null; }
    return { ok: xhr.status >= 200 && xhr.status < 300, json: json };
  }

  MOCK.getBookingDetails = function (id) {
    if (!id) return null;
    var res = request('GET', '/api/accounts/portal/bookings/' + encodeURIComponent(id));
    return res.ok && res.json ? res.json.data : null;
  };

  MOCK.addBookingInternalNote = function (bookingId, text) {
    if (!bookingId || !String(text || '').trim()) return false;
    var res = request('POST', '/api/accounts/portal/bookings/' + encodeURIComponent(bookingId) + '/notes', { text: String(text) });
    return Boolean(res.ok && res.json && res.json.success);
  };

  MOCK.addPaymentInternalComment = function (bookingId, paymentId, author, text) {
    if (!paymentId || !String(text || '').trim()) return false;
    var res = request('POST', '/api/accounts/portal/payments/' + encodeURIComponent(paymentId) + '/comments', { text: String(text) });
    return Boolean(res.ok && res.json && res.json.success);
  };

  MOCK.approveBookingPayment = function (bookingId, paymentId) {
    if (!paymentId) return false;
    var res = request('POST', '/api/accounts/portal/payments/' + encodeURIComponent(paymentId) + '/approve', {});
    return Boolean(res.ok && res.json && res.json.success);
  };

  // The activity page lists the bookings and then asks for one booking's log.
  MOCK.getAllBookings = function () {
    var res = request('GET', '/api/accounts/portal/bookings');
    var data = res.ok && res.json ? res.json.data : null;
    return (data && Array.isArray(data.bookings)) ? data.bookings : [];
  };

  MOCK.getBookingFullActivityLog = function (bookingId) {
    if (!bookingId) return [];
    var res = request('GET', '/api/accounts/portal/bookings/' + encodeURIComponent(bookingId) + '/activity');
    var data = res.ok && res.json ? res.json.data : null;
    return (data && Array.isArray(data.entries)) ? data.entries : [];
  };

  // The header pill said the whole page was hypothetical. It reads the database
  // now, with two fields the tables do not hold.
  function paintNote() {
    var l = lang();
    var pill = document.querySelector('.acc-demo-pill span[data-i18n="accounts_workspace.demo_badge"]') ||
      document.querySelector('span[data-i18n="accounts_workspace.demo_badge"]');
    if (pill) {
      pill.removeAttribute('data-i18n');
      pill.textContent = l === 'ar' ? 'بيانات مباشرة من قاعدة البيانات' : 'Live data from the database';
    }
    // The activity page loads this file for the booking data; the two unrecorded
    // fields belong to the detail page, so that page alone carries the note.
    if (document.getElementById('act-booking-id')) return;
    var host = document.querySelector('.acc-page-body') || document.querySelector('main') || document.body;
    if (!host || host.querySelector('.acc-booking-gap')) return;
    var note = document.createElement('div');
    note.className = 'acc-calc-note acc-booking-gap';
    note.setAttribute('role', 'note');
    note.style.cssText = 'margin-bottom:16px;border-inline-start:4px solid #b45309;display:flex;gap:10px;align-items:flex-start;';
    var badge = document.createElement('span');
    badge.className = 'adm-demo-badge';
    badge.style.cssText = 'display:inline-block;font-size:10px;font-weight:700;padding:1px 7px;border-radius:999px;' +
      'border:1px dashed #b45309;color:#b45309;background:rgba(180,83,9,.06);flex-shrink:0;margin-top:2px;';
    badge.textContent = l === 'ar' ? 'ناقص' : 'Missing';
    var text = document.createElement('span');
    text.style.cssText = 'font-size:13px;line-height:1.5;color:var(--color-text);';
    text.textContent = l === 'ar'
      ? 'الحجز والعميل والشركة والمدفوعات والاسترداد وسجل الحالة من قاعدة البيانات. حقلان مش متسجلين في الجداول وبالتالي بيعرضوا «—»: رقم حجز الشركة، وموسم البرنامج.'
      : 'The booking, customer, company, payments, refunds and status history come from the database. Two fields are not recorded in any table and read «—»: the tourism company\'s booking number and the program season.';
    note.appendChild(badge);
    note.appendChild(text);
    host.insertBefore(note, host.firstChild);
  }

  // The page opens with no tab marked active, so the body under the tabs reads
  // as an empty page until someone clicks one. Open the first tab for them.
  function openFirstTab() {
    var panels = document.querySelectorAll('.acc-tab-panel');
    if (!panels.length) return;
    var active = document.querySelector('.acc-tab-panel.is-active');
    if (active) return;
    var first = document.getElementById('tab-btn-overview') || document.querySelector('.acc-tab-btn');
    if (first) first.click();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', paintNote);
  else paintNote();
  window.addEventListener('accounts-lang-changed', paintNote);
  setTimeout(paintNote, 400);
  setTimeout(openFirstTab, 600);
  window.addEventListener('accounts-lang-changed', function () { setTimeout(openFirstTab, 300); });
})();
