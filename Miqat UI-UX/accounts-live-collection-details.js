/**
 * MIQAT — ACCOUNTS COLLECTION DETAILS, LIVE
 *
 * The collection page used to read one prototype receipt out of
 * accounts-mock-data.js. It now reads the payment the desk actually took, from
 * GET /api/accounts/portal/collections/:id, and its actions go to the same
 * functions the verification queue uses:
 *
 *   approve   -> POST .../collections/:id/approve   (verifies and allocates)
 *   reject    -> POST .../collections/:id/reject    (flags it, needs a reason)
 *   re-upload -> POST .../collections/:id/reupload  (records the request; the
 *                payment keeps its state because the database has no state for it)
 *   note      -> POST .../collections/:id/notes
 *
 * The payer's account and Miqat's receiving account have no columns, so they
 * read «—» and the note at the top of the page says so.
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
      // The server answers a refusal with { success:false, code, message }. Reading only
      // json.error threw that away and the page could only say "HTTP 400".
      code: (json && (json.code || (json.error && json.error.code))) || null,
      message: json && (json.message || json.error || (json.data && json.data.message)) || ('HTTP ' + xhr.status)
    };
  }

  function path(id, action) {
    return '/api/accounts/portal/collections/' + encodeURIComponent(id) + (action ? '/' + action : '');
  }

  MOCK.getCollectionDetails = function (id) {
    if (!id) return null;
    var res = request('GET', path(id));
    return res.ok && res.json ? res.json.data : null;
  };

  MOCK.approveCollection = function (id, noteText) {
    var res = request('POST', path(id, 'approve'), { note: noteText || null });
    if (res.ok && res.json && res.json.data) return { success: true, collection: res.json.data.collection };
    return { success: false, message: res.message, code: res.code };
  };

  MOCK.rejectCollection = function (id, reasonText) {
    if (!String(reasonText || '').trim()) return { success: false, message: lang() === 'ar' ? 'لازم سبب مكتوب للرفض' : 'A written reason is required' };
    var res = request('POST', path(id, 'reject'), { reason: reasonText });
    if (res.ok && res.json && res.json.data) return { success: true, collection: res.json.data.collection };
    return { success: false, message: res.message, code: res.code };
  };

  MOCK.requestCollectionReupload = function (id, reasonText) {
    if (!String(reasonText || '').trim()) return { success: false, message: lang() === 'ar' ? 'اكتب المطلوب رفعه' : 'Say what has to be re-uploaded' };
    var res = request('POST', path(id, 'reupload'), { reason: reasonText });
    if (res.ok && res.json && res.json.data) return { success: true, collection: res.json.data.collection };
    return { success: false, message: res.message, code: res.code };
  };

  MOCK.addCollectionNote = function (id, text) {
    var res = request('POST', path(id, 'notes'), { text: text });
    return Boolean(res.ok && res.json && res.json.success);
  };

  function paintNote() {
    var l = lang();
    var pill = document.querySelector('.acc-pill-retired span[data-i18n="accounts_workspace.demo_badge"]') ||
      document.querySelector('span[data-i18n="accounts_workspace.demo_badge"]');
    if (pill) {
      pill.removeAttribute('data-i18n');
    }
    var host = document.querySelector('.acc-page-body') || document.querySelector('main') || document.body;
    if (!host || host.querySelector('.acc-col-gap')) return;
    var note = document.createElement('div');
    note.className = 'acc-calc-note acc-col-gap';
    note.setAttribute('role', 'note');
    note.style.cssText = 'margin-bottom:16px;border-inline-start:4px solid #b45309;display:flex;gap:10px;align-items:flex-start;';
    var badge = document.createElement('span');
    badge.className = 'adm-badge-retired';
    badge.style.cssText = 'display:inline-block;font-size:10px;font-weight:700;padding:1px 7px;border-radius:999px;' +
      'border:1px dashed #b45309;color:#b45309;background:rgba(180,83,9,.06);flex-shrink:0;margin-top:2px;';
    badge.textContent = l === 'ar' ? 'ناقص' : 'Missing';
    var text = document.createElement('span');
    text.style.cssText = 'font-size:13px;line-height:1.5;color:var(--color-text);';
    text.textContent = l === 'ar'
      ? 'التحصيل والعميل والحجز والمبلغ وحالة التحقق من جدول المدفوعات. حساب المُحوِّل وحساب ميقات المستلم غير مسجلين في أي جدول، ويُعرض مكانهما «—». طلب إعادة الرفع يُسجل كحدث على الدفعة دون أن يغيّر حالتها، لأنه لا توجد حالة محفوظة له.'
      : 'The collection, customer, booking, amount and verification state come from the payments table. The payer account and Miqat\'s receiving account are not recorded in any table and read «—». A re-upload request is recorded as an event on the payment without changing its state, because no stored state exists for it.';
    note.appendChild(badge);
    note.appendChild(text);
    host.insertBefore(note, host.firstChild);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', paintNote);
  else paintNote();
  window.addEventListener('accounts-lang-changed', paintNote);
  setTimeout(paintNote, 400);
})();
