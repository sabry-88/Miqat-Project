/**
 * MIQAT - A PORTAL'S NOTICE FEED
 *
 * One small card at the top of the content column, fed by the portal's own
 * endpoint (`/api/sales/notifications`, `/api/accounts/notifications`). Every
 * row is written by the event that caused it on the server, never seeded.
 *
 * Put it on a page with the portal it belongs to:
 *   <script src="./portal-notifications.js" data-portal="sales"></script>
 */
(function () {
  'use strict';

  var script = document.currentScript;
  var portal = (script && script.getAttribute('data-portal')) || document.body.getAttribute('data-notif-portal');
  if (!portal) return;
  if (document.getElementById('portal-notif-card')) return;

  var PRIORITY_AR = { urgent: 'عاجل', high: 'مهم', normal: 'عادي', low: 'منخفض' };
  var PRIORITY_CLS = { urgent: 'status-pill-slate', high: 'status-pill-amber', normal: 'status-pill-blue', low: 'status-pill-navy' };
  var TITLES = { sales: 'التنبيهات', accounts: 'التنبيهات' };

  function token() {
    try { return localStorage.getItem('miqat_token') || sessionStorage.getItem('miqat_token') || ''; } catch (_) { return ''; }
  }

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function api(path, options) {
    var headers = { 'content-type': 'application/json' };
    var t = token();
    if (t) headers.authorization = 'Bearer ' + t;
    return fetch(path, Object.assign({ headers: headers, credentials: 'include' }, options || {}))
      .then(function (res) { return res.json().catch(function () { return {}; }); });
  }

  function when(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso || '').slice(0, 16).replace('T', ' ');
    return d.toLocaleString('ar-EG', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  }

  function row(n) {
    return '<div class="portal-notif-row' + (n.is_read ? ' is-read' : '') + '">' +
      '<div style="display:flex;justify-content:space-between;gap:0.5rem;align-items:center;">' +
        '<strong>' + esc(n.title_ar) + '</strong>' +
        '<span class="status-pill ' + (PRIORITY_CLS[n.priority] || 'status-pill-blue') + '">' + esc(PRIORITY_AR[n.priority] || n.priority) + '</span>' +
      '</div>' +
      (n.body_ar ? '<div style="font-size:0.82rem;">' + esc(n.body_ar) + '</div>' : '') +
      '<div style="display:flex;gap:0.5rem;align-items:center;margin-top:0.3rem;font-size:0.75rem;color:var(--color-text-muted);">' +
        '<span>' + esc(when(n.created_at)) + '</span>' +
        (n.requires_action ? '<span class="status-pill status-pill-gold">يحتاج إجراء</span>' : '') +
        (n.action_url ? '<a class="acc-btn acc-btn-secondary acc-btn-sm" href="' + esc(n.action_url) + '">فتح</a>' : '') +
        (n.is_read ? '' : '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-portal-notif-read="' + esc(n.id) + '">تعليم كمقروء</button>') +
      '</div>' +
    '</div>';
  }

  function mount() {
    var host = document.querySelector('main') || document.body;
    var card = document.createElement('section');
    card.className = 'sls-card';
    card.id = 'portal-notif-card';
    card.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;">' +
        '<h2 class="sls-card-title">' + esc(TITLES[portal] || 'التنبيهات') + '</h2>' +
        '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="portal-notif-readall">تعليم الكل كمقروء</button>' +
      '</div>' +
      '<p class="sls-card-desc" id="portal-notif-summary">…</p>' +
      '<p class="sls-card-desc" style="font-size:0.78rem;">هذه البطاقة وحدها تُقرأ من قاعدة البيانات: تنبيهات حقيقية فقط.</p>' +
      '<div id="portal-notif-list" style="display:grid;gap:0.55rem;"></div>';
    // Sit under the page's own prototype banner when there is one, so the two
    // notes read in order: what is prototype, then what is live.
    const banner = host.querySelector('.acc-notice');
    if (banner && banner.parentNode === host) host.insertBefore(card, banner.nextSibling);
    else host.insertBefore(card, host.firstChild);
    return card;
  }

  function render(card) {
    return api('/api/' + portal + '/notifications').then(function (res) {
      var items = (res && res.data) || [];
      var summary = (res && res.summary) || { total: items.length, unread: 0 };
      var summaryEl = card.querySelector('#portal-notif-summary');
      var listEl = card.querySelector('#portal-notif-list');
      if (summaryEl) {
        summaryEl.textContent = items.length
          ? (summary.unread + ' غير مقروء من ' + items.length)
          : 'لا توجد تنبيهات بعد. تظهر هنا عند حدوث شيء فعلي.';
      }
      if (listEl) listEl.innerHTML = items.map(row).join('');
    }).catch(function () {
      var summaryEl = card.querySelector('#portal-notif-summary');
      if (summaryEl) summaryEl.textContent = 'تعذر قراءة التنبيهات.';
    });
  }

  function start() {
    var card = mount();
    render(card);
    card.addEventListener('click', function (ev) {
      var readBtn = ev.target.closest('[data-portal-notif-read]');
      if (readBtn) {
        readBtn.disabled = true;
        api('/api/' + portal + '/notifications/' + encodeURIComponent(readBtn.getAttribute('data-portal-notif-read')) + '/read', { method: 'POST' })
          .then(function () { return render(card); });
        return;
      }
      if (ev.target.id === 'portal-notif-readall') {
        api('/api/' + portal + '/notifications/read-all', { method: 'POST' }).then(function () { return render(card); });
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
