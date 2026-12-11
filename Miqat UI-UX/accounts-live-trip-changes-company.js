/**
 * MIQAT — ACCOUNTS PROGRAM CHANGES FOR ONE COMPANY, LIVE
 *
 *   GET /api/accounts/portal/trip-changes/:companyId  -> the company, its change
 *   requests and their counts, all from the database.
 *
 * The WhatsApp button on that page is not wired to a send: messaging a tourism
 * company is a message as the user, and nothing in this task authorises it. It
 * reports that instead of pretending a message went out.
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

  function load(companyId) {
    if (!companyId) return null;
    if (!cache[companyId]) cache[companyId] = get('/api/accounts/portal/trip-changes/' + encodeURIComponent(companyId));
    return cache[companyId];
  }

  // The page opens on the first registered company when the URL carries no
  // ?company= id, so it needs the register list too.
  var register = null;
  MOCK.getTourismCompaniesWithModifications = function () {
    if (register === null) {
      var d = get('/api/accounts/portal/trip-changes');
      register = (d && d.companies) || [];
    }
    return register;
  };

  MOCK.getCompanyDetails = function (companyId) {
    var d = load(companyId);
    return d ? d.company : null;
  };
  MOCK.getCompanyModificationRequests = function (companyId) {
    var d = load(companyId);
    return d ? d.requests : [];
  };
  MOCK.getCompanyModificationSummary = function (companyId) {
    var d = load(companyId);
    return d ? d.summary : { total: 0, new: 0, in_progress: 0, completed: 0 };
  };
  MOCK.sendMockWhatsAppNotification = function () {
    return {
      success: false,
      message: lang() === 'ar'
        ? 'الإرسال عبر واتساب مش مفعّل من هنا: إرسال رسالة لشركة سياحة باسم المستخدم محتاج موافقته.'
        : 'WhatsApp sending is not enabled here: messaging a tourism company as the user needs their approval.'
    };
  };

  function paintNote() {
    var l = lang();
    var pill = document.querySelector('.acc-demo-pill span[data-i18n="accounts_workspace.demo_badge"]') ||
      document.querySelector('span[data-i18n="accounts_workspace.demo_badge"]');
    if (pill) {
      pill.removeAttribute('data-i18n');
      pill.textContent = l === 'ar' ? 'بيانات حقيقية من قاعدة البيانات' : 'Live data from the database';
    }
    var host = document.querySelector('.acc-page-body') || document.querySelector('main') || document.body;
    if (!host || host.querySelector('.acc-tcc-gap')) return;
    var note = document.createElement('div');
    note.className = 'acc-calc-note acc-tcc-gap';
    note.setAttribute('role', 'note');
    note.style.cssText = 'margin-bottom:16px;border-inline-start:4px solid var(--color-primary);display:flex;gap:10px;align-items:flex-start;';
    var text = document.createElement('span');
    text.style.cssText = 'font-size:13px;line-height:1.5;color:var(--color-text);';
    text.textContent = l === 'ar'
      ? 'بيانات الشركة وطلبات التعديل من قاعدة البيانات. زر واتساب مش بيرسل رسالة من هنا، لأن إرسال رسالة لشركة باسم المستخدم محتاج موافقته.'
      : 'The company and its change requests come from the database. The WhatsApp button does not send from here, because messaging a company as the user needs their approval.';
    note.appendChild(text);
    host.insertBefore(note, host.firstChild);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', paintNote);
  else paintNote();
  window.addEventListener('accounts-lang-changed', paintNote);
  setTimeout(paintNote, 400);
})();
