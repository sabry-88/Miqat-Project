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
 * The company's own confirmation of the remainder is the last rung: it is stored
 * on the settlement row with who recorded it and when, and it is what closes the
 * settlement. Only an executed settlement can be confirmed, and it is terminal.
 *
 *   POST .../settlements/:id/confirm   executed -> confirmed  (settlements.confirm)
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
  // The last rung: the company confirming it received the settlement. It closes
  // the settlement and moves no money; the transfer already happened.
  MOCK.confirmSettlementReceipt = function (id) {
    var res = request('POST', path(id, 'confirm'), {});
    if (res.ok && res.json && res.json.data) return { success: true, settlement: res.json.data.settlement };
    return { success: false, message: res.message };
  };

  MOCK.addSettlementNote = function (id, text) {
    var res = request('POST', path(id, 'notes'), { text: text });
    if (res.ok && res.json && res.json.data) return { success: true, settlement: res.json.data.settlement };
    return { success: false, message: res.message };
  };

  function paintNote() {
    var l = lang();
    var pill = document.querySelector('.acc-pill-retired span[data-i18n="accounts_workspace.demo_badge"]') ||
      document.querySelector('span[data-i18n="accounts_workspace.demo_badge"]');
    if (pill) {
      pill.removeAttribute('data-i18n');
    }
    var host = document.querySelector('.acc-page-body') || document.querySelector('main') || document.body;
    if (!host || host.querySelector('.acc-set-gap')) return;
    var note = document.createElement('div');
    note.className = 'acc-calc-note';
    note.setAttribute('role', 'note');
    note.style.cssText = 'margin-bottom:16px;border-inline-start:4px solid #b45309;display:flex;gap:10px;align-items:flex-start;';
    var text = document.createElement('span');
    text.style.cssText = 'font-size:13px;line-height:1.5;color:var(--color-text);';
    text.textContent = l === 'ar'
      ? 'التسوية والمبالغ وحالتها وسجل خطواتها من جدول التسويات. تأكيد الشركة لاستلام التسوية بيتسجل على التسوية نفسها بتاريخه ومين سجله، وهو اللي بيقفلها؛ وبيبان «لسه متأكدش» لحد ما يتسجل.'
      : 'The settlement, its amounts, its state and its step history come from the settlements table. The company confirming receipt is recorded on the settlement with its time and who recorded it, and that is what closes it; until then it reads «not confirmed yet».';
    note.appendChild(text);
    host.insertBefore(note, host.firstChild);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', paintNote);
  else paintNote();
  window.addEventListener('accounts-lang-changed', paintNote);
  setTimeout(paintNote, 400);
})();
