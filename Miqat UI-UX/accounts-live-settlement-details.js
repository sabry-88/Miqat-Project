/**
 * MIQAT — ACCOUNTS SETTLEMENT DETAILS, LIVE
 *
 * The settlement page used to read and move one prototype settlement. It now
 * reads the stored row and moves it along the ladder the owner described:
 *
 *   eligible (مؤهلة للمراجعة) --submit--> prepared (بانتظار اعتماد الإدارة)
 *   --approve--> approved --execute--> executed (بانتظار تأكيد الشركة) --> confirmed
 *   returned (معادة للتحديل) is the bounce back to the preparer, who
 *   re-prepares it (eligible) and submits it again.
 *
 *   GET  /api/accounts/portal/settlements/:id
 *   POST .../settlements/:id/prepare   returned -> eligible
 *   POST .../settlements/:id/submit    eligible|returned -> prepared
 *   POST .../settlements/:id/approve   prepared -> approved  (admin only)
 *   POST .../settlements/:id/return    prepared|eligible -> returned  (admin only, reason)
 *   POST .../settlements/:id/execute   approved -> executed  (admin only, bank ref)
 *   POST .../settlements/:id/notes     an internal note on the settlement
 *
 * The company's own confirmation of the remainder has no column, so it reads as
 * not recorded and the note at the top of the page says so.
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
    try { xhr.open(method, path, false); } catch (e) { return { ok: false, json: null, message: 'network' }; }
    xhr.setRequestHeader('Accept', 'application/json');
    var token = authToken();
    if (token) xhr.setRequestHeader('Authorization', 'Bearer ' + token);
    var payload = null;
    if (body !== undefined && body !== null) {
      xhr.setRequestHeader('Content-Type', 'application/json');
      payload = JSON.stringify(body);
    }
    try { xhr.send(payload); } catch (e) { return { ok: false, json: null, message: 'network' }; }
    var json = null;
    try { json = JSON.parse(xhr.responseText); } catch (e) { json = null; }
    return {
      ok: xhr.status >= 200 && xhr.status < 300,
      json: json,
      message: (json && (json.error || (json.data && json.data.message))) || ('HTTP ' + xhr.status)
    };
  }

  function path(id, action) {
    return '/api/accounts/portal/settlements/' + encodeURIComponent(id) + (action ? '/' + action : '');
  }

  function move(id, action, body) {
    var res = request('POST', path(id, action), body || {});
    if (res.ok && res.json && res.json.data) return { success: true, settlement: res.json.data.settlement || res.json.data };
    return { success: false, message: res.message };
  }

  MOCK.getSettlementDetails = function (id) {
    if (!id) return null;
    var res = request('GET', path(id));
    return res.ok && res.json ? res.json.data : null;
  };

  MOCK.prepareSettlement = function (id) { return move(id, 'prepare'); };
  MOCK.submitSettlementForApproval = function (id) { return move(id, 'submit'); };
  MOCK.adminApproveSettlement = function (id) { return move(id, 'approve'); };
  MOCK.adminReturnSettlement = function (id, reason) {
    if (!String(reason || '').trim()) return { success: false, message: lang() === 'ar' ? 'لازم سبب مكتوب للإعادة' : 'A written reason is required' };
    return move(id, 'return', { reason: reason });
  };
  MOCK.adminExecuteTransfer = function (id, data) {
    var d = data || {};
    var bankReference = d.bank_reference || d.transfer_ref || d.reference || null;
    if (!bankReference) return { success: false, message: lang() === 'ar' ? 'لازم مرجع التحويل البنكي' : 'A bank reference is required' };
    return move(id, 'execute', { bankReference: bankReference });
  };
  MOCK.addSettlementNote = function (id, text) {
    var res = request('POST', path(id, 'notes'), { text: text });
    if (res.ok && res.json && res.json.data) return { success: true, settlement: res.json.data.settlement };
    return { success: false, message: res.message };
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
    if (!host || host.querySelector('.acc-set-gap')) return;
    var note = document.createElement('div');
    note.className = 'acc-calc-note acc-set-gap';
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
      ? 'التسوية والمبالغ وحالتها وسجل خطواتها من جدول التسويات. تأكيد الشركة لاستلام المتبقي مش متسجل في أي حقل، فبيتعرض «غير مسجّل» بدل ما يبان كأنه مؤكد.'
      : 'The settlement, its amounts, its state and its step history come from the settlements table. The company confirming the remainder is not stored in any field, so it reads «not recorded» rather than looking confirmed.';
    note.appendChild(badge);
    note.appendChild(text);
    host.insertBefore(note, host.firstChild);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', paintNote);
  else paintNote();
  window.addEventListener('accounts-lang-changed', paintNote);
  setTimeout(paintNote, 400);
})();
