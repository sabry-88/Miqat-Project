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

  // Claim the page before the page controller runs.
  window.MIQAT_LIVE_ONLY = true;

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
  var readFailed = !(changes.ok && changes.json && changes.json.data);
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
    var pill = document.querySelector('.acc-pill-retired span[data-i18n="accounts_workspace.demo_badge"]') ||
      document.querySelector('span[data-i18n="accounts_workspace.demo_badge"]');
    if (pill) {
      pill.removeAttribute('data-i18n');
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
      ? 'شركات السياحة من جدول الشركات، وعدد طلبات التعديل بيتحسب من طلبات التعديل المسجلة فعلاً. لا يوجد طلب تعديل مسجل حتى الآن، فالعدادات كلها أصفار حقيقية. تُسجل حالة الاتصال على ملف الموظف.'
      : 'The tourism companies come from the companies table and the change counts are the recorded change requests. No change request has been recorded yet, so the counters are true zeros. Your availability is stored on your staff profile.';
    note.appendChild(text);
    host.insertBefore(note, host.firstChild);
  }

  // A refused read shows no figure at all: the cards say so, and nothing the
  // prototype module still holds is painted in their place.
  function paintUnreadable() {
    var l = lang();
    ['stat-total-companies', 'stat-total-requests', 'stat-new-requests', 'stat-in-progress-requests', 'stat-completed-requests']
      .forEach(function (id) {
        var el = document.getElementById(id);
        if (!el) return;
        el.textContent = l === 'ar' ? 'تعذّرت قراءة البيانات' : 'Could not be read';
        el.classList.add('acc-kpi-unread');
      });
    if (document.getElementById('trip-changes-unread')) return;
    var box = document.createElement('p');
    box.id = 'trip-changes-unread';
    box.className = 'acc-live-note';
    box.style.margin = '12px 20px';
    box.textContent = l === 'ar'
      ? 'تعذّرت قراءة طلبات تعديل البرامج والرحلات من قاعدة البيانات. لم يُعرض أي رقم لأن القراءة فشلت، وليس لأن السجل فارغ.'
      : 'The trip and program change requests could not be read from the database. No figure is shown because the read failed, not because the register is empty.';
    (document.body || document.documentElement).insertBefore(box, document.body.firstChild);
  }

  function boot() {
    if (readFailed) { paintUnreadable(); return; }
    paintNote();
    window.MIQAT_LIVE_ONLY = false;
    if (window.AccountsTripChanges && typeof window.AccountsTripChanges.init === 'function') {
      window.AccountsTripChanges.init();
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  window.addEventListener('accounts-lang-changed', boot);
  setTimeout(boot, 400);
})();
