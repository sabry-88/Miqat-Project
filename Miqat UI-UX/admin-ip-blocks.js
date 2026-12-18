/**
 * MIQAT — THE IP BLOCK CARD ON THE SYSTEM-HEALTH PAGE
 *
 * This card shows two different things and never confuses them:
 *   - the recorded decisions: which address, why, who blocked it and when, who lifted it;
 *   - whether those decisions are being enforced on this deployment, which depends on the
 *     client-address source being configured. With no configuration the card says, in one
 *     line, that nothing is being blocked and why - because the application cannot vouch
 *     for the address it reads.
 *
 * The control that used to sit here wrote to a list on the page and nothing read it. This
 * one posts to the server, reloads the list from the server, and prints the server's own
 * reason when it refuses.
 */
(function () {
  'use strict';

  var CARD = 'sh-ip-policy-card';
  var LIST = '/api/admin/security/ip-blocks';
  var STATUS = '/api/admin/security/ip-blocks/status';

  function lang() {
    try { return localStorage.getItem('miqat_lang') === 'en' ? 'en' : 'ar'; } catch (e) { return 'ar'; }
  }

  function t(ar, en) { return lang() === 'en' ? en : ar; }

  function esc(v) {
    return String(v === null || v === undefined ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function api(path, options) {
    // Its own request on purpose: the card must post the same shape the route accepts, and
    // a wrapper that reshapes the body silently is how a control ends up sending nothing.
    var xhr = new XMLHttpRequest();
    return new Promise(function (resolve, reject) {
      try { xhr.open((options && options.method) || 'GET', path, true); } catch (e) { return reject(e); }
      xhr.setRequestHeader('Accept', 'application/json');
      var token = null;
      try { token = localStorage.getItem('miqat_token'); } catch (e) {}
      if (token) xhr.setRequestHeader('Authorization', 'Bearer ' + token);
      if (options && options.body) xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.onload = function () {
        var body = null;
        try { body = JSON.parse(xhr.responseText); } catch (e) {}
        if (xhr.status >= 200 && xhr.status < 300) resolve(body);
        else reject(Object.assign(new Error((body && (body.message || body.error)) || ('HTTP ' + xhr.status)), { body: body, status: xhr.status }));
      };
      xhr.onerror = function () { reject(new Error('network')); };
      xhr.send(options && options.body ? JSON.stringify(options.body) : null);
    });
  }

  function fmtDate(v) {
    if (!v) return '—';
    return String(v).replace('T', ' ').slice(0, 16);
  }

  function statusLine(enforcement) {
    if (!enforcement) return t('حالة التنفيذ غير معروفة: تعذّر قراءة الإعداد من الخادم.', 'Enforcement status unknown: the configuration could not be read from the server.');
    if (enforcement.configured) {
      var detail = lang() === 'en' ? (enforcement.detail_en || enforcement.detail || '') : (enforcement.detail_ar || '');
      return t('التنفيذ مفعّل: مصدر العنوان «' + (enforcement.source === 'socket' ? 'عنوان الاتصال نفسه' : 'X-Forwarded-For') + '»' +
        (enforcement.hops ? ' مع ' + enforcement.hops + ' وسيط موثوق' : '') + '. ' + detail,
        'Enforcement on: source "' + enforcement.source + '"' + (enforcement.hops ? ', ' + enforcement.hops + ' trusted hop(s)' : '') + '. ' + detail);
    }
    return t('التنفيذ متوقف: ' + (enforcement.detail_ar || 'مصدر عنوان العميل غير مُعدّ.') +
      ' الحظر المسجّل هنا قرار مسجّل ولا يمنع أي طلب حتى يُضبط المصدر.',
      'Enforcement off: ' + (enforcement.detail_en || 'no client-address source is configured.') +
      ' A recorded block is a decision, and it refuses no request until that source is set.');
  }

  function rowHtml(b) {
    return '<tr>' +
      '<td><bdi dir="ltr">' + esc(b.address) + '</bdi><br><span class="sls-item-meta">' + esc(b.family) + '</span></td>' +
      '<td>' + esc(b.reason) + '</td>' +
      '<td>' + esc(b.blocked_by || b.blocked_by_user_id || '—') + '<br><span class="sls-item-meta">' + esc(fmtDate(b.blocked_at)) + '</span></td>' +
      '<td>' + (b.active ? '<span class="status-pill status-pill-amber">' + esc(t('نشط', 'Active')) + '</span>'
        : esc(b.lifted_by || b.lifted_by_user_id || '—') + '<br><span class="sls-item-meta">' + esc(fmtDate(b.lifted_at)) + '</span>') + '</td>' +
      '<td>' + (b.active ? '<button type="button" class="btn btn-secondary" data-lift="' + esc(b.id) + '">' + esc(t('رفع الحظر', 'Lift')) + '</button>' : '—') + '</td>' +
      '</tr>';
  }

  function render(enforcement, blocks, error, message) {
    var card = document.getElementById(CARD);
    if (!card) return;
    var head = '<header class="sls-card-head"><div>' +
      '<h2 class="sls-card-title">' + esc(t('حظر عناوين IP', 'IP Blocking')) + '</h2>' +
      '<p class="sls-card-desc" id="sh-ip-status">' + esc(statusLine(enforcement)) + '</p>' +
      '</div></header>';

    if (error) {
      card.innerHTML = head + '<p class="sls-item-meta" id="sh-ip-error">' + esc(error) + '</p>';
      return;
    }

    var form = '<form id="sh-ip-form" style="display:flex;gap:8px;flex-wrap:wrap;margin:12px 0;">' +
      '<input type="text" id="sh-ip-address" class="acc-input" dir="ltr" placeholder="' + esc(t('عنوان IPv4 أو IPv6', 'IPv4 or IPv6 address')) + '" style="flex:1 1 220px;">' +
      '<input type="text" id="sh-ip-reason" class="acc-input" placeholder="' + esc(t('سبب الحظر (مطلوب)', 'Reason (required)')) + '" style="flex:2 1 280px;">' +
      '<button type="submit" class="btn btn-primary">' + esc(t('تسجيل حظر', 'Record a block')) + '</button>' +
      '</form>';

    var table = blocks && blocks.length
      ? '<div class="acc-table-responsive"><table class="acc-table"><thead><tr>' +
        '<th>' + esc(t('العنوان', 'Address')) + '</th>' +
        '<th>' + esc(t('السبب', 'Reason')) + '</th>' +
        '<th>' + esc(t('من حظره ومتى', 'Blocked by')) + '</th>' +
        '<th>' + esc(t('الحالة / من رفعه', 'State / lifted by')) + '</th>' +
        '<th></th></tr></thead><tbody>' + blocks.map(rowHtml).join('') + '</tbody></table></div>'
      : '<p class="sls-item-meta">' + esc(t('لا يوجد أي عنوان مسجّل في جدول الحظر.', 'No address is recorded in the block table.')) + '</p>';

    card.innerHTML = head + form +
      (message ? '<p class="sls-item-meta" id="sh-ip-message" style="font-weight:700;">' + esc(message) + '</p>' : '') +
      table;
    wire();
  }

  function reload(message) {
    return Promise.all([
      api(STATUS, { method: 'GET' }).catch(function () { return null; }),
      api(LIST, { method: 'GET' }).catch(function (e) { return { __error: e }; })
    ]).then(function (out) {
      var statusRes = out[0];
      var listRes = out[1];
      var enforcement = statusRes && (statusRes.data ? statusRes.data.enforcement : statusRes.enforcement) || null;
      if (listRes && listRes.__error) {
        render(enforcement, [], (listRes.__error.message || String(listRes.__error)), null);
        return;
      }
      var rows = listRes && (listRes.data || listRes.rows) || [];
      var enf = (listRes && listRes.enforcement) || enforcement;
      render(enf, rows, null, message || null);
    });
  }

  function wire() {
    var form = document.getElementById('sh-ip-form');
    if (form) {
      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var address = (document.getElementById('sh-ip-address') || {}).value || '';
        var reason = (document.getElementById('sh-ip-reason') || {}).value || '';
        api(LIST, { method: 'POST', body: { address: address.trim(), reason: reason.trim() } })
          .then(function () { return reload(t('تم تسجيل الحظر.', 'Block recorded.')); })
          .catch(function (e) { return reload(t('لم يُسجّل الحظر: ', 'The block was not recorded: ') + (e.message || String(e))); });
      });
    }
    Array.prototype.forEach.call(document.querySelectorAll('[data-lift]'), function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-lift');
        var reason = window.prompt(t('سبب رفع الحظر (مطلوب):', 'Reason for lifting (required):'), '');
        if (reason === null) return;
        api(LIST + '/' + encodeURIComponent(id) + '/lift', { method: 'POST', body: { reason: String(reason).trim() } })
          .then(function () { return reload(t('تم رفع الحظر.', 'Block lifted.')); })
          .catch(function (e) { return reload(t('لم يُرفع الحظر: ', 'The block was not lifted: ') + (e.message || String(e))); });
      });
    });
  }

  function boot() {
    if (!document.getElementById(CARD)) return;
    reload(null);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
