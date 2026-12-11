/**
 * MIQAT — ACCOUNTS CUSTOMER DETAILS, LIVE
 *
 * The customer page used to read a prototype customer out of
 * accounts-mock-data.js. It now reads the person the database holds, with their
 * bookings, payments, refunds and timeline, from
 * GET /api/accounts/portal/customers/:id.
 *
 * Two sections on the page have no table behind them: a separate receipt
 * register (the payments table is the record of money received) and
 * program-modification requests. Both come back empty, and the note at the top
 * of the page says so.
 */
(function () {
  'use strict';

  var MOCK = window.AccountsMockData;
  if (!MOCK) return;
  var cache = {};

  function lang() {
    try { return localStorage.getItem('miqat_lang') === 'en' ? 'en' : 'ar'; } catch (e) { return 'ar'; }
  }

  function authToken() {
    try { return localStorage.getItem('miqat_token'); } catch (e) { return null; }
  }

  function get(path) {
    var xhr = new XMLHttpRequest();
    try { xhr.open('GET', path, false); } catch (e) { return null; }
    xhr.setRequestHeader('Accept', 'application/json');
    var token = authToken();
    if (token) xhr.setRequestHeader('Authorization', 'Bearer ' + token);
    try { xhr.send(null); } catch (e) { return null; }
    if (!(xhr.status >= 200 && xhr.status < 300)) return null;
    var json = null;
    try { json = JSON.parse(xhr.responseText); } catch (e) { return null; }
    return json ? json.data : null;
  }

  MOCK.getCustomerDetails = function (id) {
    if (!id) return null;
    var data = get('/api/accounts/portal/customers/' + encodeURIComponent(id));
    if (data) cache[id] = data;
    return data;
  };

  MOCK.getCustomerFinancialSummary = function (id) {
    if (!id) return null;
    if (cache[id] && cache[id].summary) return cache[id].summary;
    var data = get('/api/accounts/portal/customers/' + encodeURIComponent(id));
    if (data) cache[id] = data;
    return data ? data.summary : null;
  };

  function paintNote() {
    var l = lang();
    var pill = document.querySelector('.acc-demo-pill span[data-i18n="accounts_workspace.demo_badge"]') ||
      document.querySelector('span[data-i18n="accounts_workspace.demo_badge"]');
    if (pill) {
      pill.removeAttribute('data-i18n');
      pill.textContent = l === 'ar' ? 'بيانات مباشرة من قاعدة البيانات' : 'Live data from the database';
    }
    var host = document.querySelector('.acc-page-body') || document.querySelector('main') || document.body;
    if (!host || host.querySelector('.acc-cust-gap')) return;
    var note = document.createElement('div');
    note.className = 'acc-calc-note acc-cust-gap';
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
      ? 'العميل وحجوزاته ومدفوعاته واسترداداته من قاعدة البيانات. قسمان فاضيان لأن مفيش جدول وراهم: سجل الإيصالات (جدول المدفوعات هو سجل استلام المبالغ)، وطلبات تعديل البرنامج.'
      : 'The customer, their bookings, payments and refunds come from the database. Two sections are empty because no table records them: a separate receipt register (the payments table is the record of money received) and program-modification requests.';
    note.appendChild(badge);
    note.appendChild(text);
    host.insertBefore(note, host.firstChild);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', paintNote);
  else paintNote();
  window.addEventListener('accounts-lang-changed', paintNote);
  setTimeout(paintNote, 400);
})();
