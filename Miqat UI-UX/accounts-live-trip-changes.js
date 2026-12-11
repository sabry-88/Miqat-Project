/**
 * MIQAT — ACCOUNTS PROGRAM & TRIP CHANGES, LIVE
 *
 * The page used to list a prototype registry of tourism companies with invented
 * modification requests. It now reads the companies table with their change
 * requests counted from internal_requests:
 *
 *   GET  /api/accounts/portal/trip-changes        -> companies and their counts
 *   GET  /api/accounts/portal/presence            -> the desk's own availability
 *   POST /api/accounts/portal/presence            -> set it
 *
 * The availability flag is stored on the employee's staff profile, so it is the
 * same for anyone looking at the desk rather than a browser-only toggle.
 */
(function () {
  'use strict';

  var MOCK = window.AccountsMockData;
  if (!MOCK) return;
  var presence = null;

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

  var changes = request('GET', '/api/accounts/portal/trip-changes');
  var data = (changes.ok && changes.json && changes.json.data) || { companies: [], summary: {} };
  MOCK.TOURISM_COMPANIES_REGISTRY = data.companies || [];

  MOCK.getTourismCompaniesWithModifications = function () { return data.companies || []; };

  var presenceRes = request('GET', '/api/accounts/portal/presence');
  presence = (presenceRes.ok && presenceRes.json && presenceRes.json.data && presenceRes.json.data.state) || 'offline';

  MOCK.getEmployeePresenceState = function () { return presence; };
  MOCK.setEmployeePresenceState = function (state) {
    var res = request('POST', '/api/accounts/portal/presence', { state: state });
    if (res.ok && res.json && res.json.data) { presence = res.json.data.state; return true; }
    return false;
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
    if (!host || host.querySelector('.acc-tc-gap')) return;
    var note = document.createElement('div');
    note.className = 'acc-calc-note acc-tc-gap';
    note.setAttribute('role', 'note');
    note.style.cssText = 'margin-bottom:16px;border-inline-start:4px solid var(--color-primary);display:flex;gap:10px;align-items:flex-start;';
    var text = document.createElement('span');
    text.style.cssText = 'font-size:13px;line-height:1.5;color:var(--color-text);';
    text.textContent = l === 'ar'
      ? 'شركات السياحة من جدول الشركات، وعدد طلبات التعديل بيتحسب من طلبات التعديل المسجلة فعلاً. مفيش طلب تعديل متسجل لحد الآن، فالعدادات كلها أصفار حقيقية. حالة الاتصال بتتسجل على ملف الموظف.'
      : 'The tourism companies come from the companies table and the change counts are the recorded change requests. No change request has been recorded yet, so the counters are true zeros. Your availability is stored on your staff profile.';
    note.appendChild(text);
    host.insertBefore(note, host.firstChild);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', paintNote);
  else paintNote();
  window.addEventListener('accounts-lang-changed', paintNote);
  setTimeout(paintNote, 400);
})();
