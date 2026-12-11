/**
 * MIQAT - ADMIN NOTICES
 *
 * The admin side of the notification feed: a booking came in, a payment landed,
 * a contract came back signed, a cancellation is waiting for a decision. Every
 * row is written by the event that caused it (server/repos/opsRepo.js), never
 * seeded, and this panel only reads /api/admin/notifications.
 *
 * It drops one card at the top of the page's content column, so a page that
 * includes the script gets the feed without knowing anything about it.
 */
(function () {
  'use strict';

  var AW = window.AdminWorkspace;
  if (!AW || typeof AW.apiFetch !== 'function') return;
  if (document.getElementById('adm-notif-card')) return;

  var PRIORITY_AR = { urgent: 'عاجل', high: 'مهم', normal: 'عادي', low: 'منخفض' };
  var PRIORITY_CLS = { urgent: 'status-pill-slate', high: 'status-pill-amber', normal: 'status-pill-blue', low: 'status-pill-navy' };

  function en() { return AW.isEn ? AW.isEn() : false; }

  function when(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso || '').slice(0, 16).replace('T', ' ');
    return d.toLocaleString('ar-EG', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  }

  function row(n) {
    var e = en();
    return '<div class="adm-notif-row' + (n.is_read ? ' is-read' : '') + '" data-notif="' + AW.esc(n.id) + '">' +
      '<div class="adm-usr-kpi-top">' +
        '<strong>' + AW.esc(e && n.title_en ? n.title_en : n.title_ar) + '</strong>' +
        '<span class="status-pill ' + (PRIORITY_CLS[n.priority] || 'status-pill-blue') + '">' + AW.esc(PRIORITY_AR[n.priority] || n.priority) + '</span>' +
      '</div>' +
      '<div style="font-size:0.82rem;">' + AW.esc(e && n.body_en ? n.body_en : (n.body_ar || '')) + '</div>' +
      '<div style="display:flex;gap:0.5rem;align-items:center;margin-top:0.35rem;font-size:0.75rem;color:var(--color-text-muted);">' +
        '<span>' + AW.esc(when(n.created_at)) + '</span>' +
        (n.requires_action ? '<span class="status-pill status-pill-gold">' + AW.esc(e ? 'Needs action' : 'يحتاج إجراء') + '</span>' : '') +
        (n.action_url ? '<a class="acc-btn acc-btn-secondary acc-btn-sm" href="' + AW.esc(n.action_url) + '">' + AW.esc(e ? 'Open' : 'فتح') + '</a>' : '') +
        (n.is_read ? '' : '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-notif-read="' + AW.esc(n.id) + '">' + AW.esc(e ? 'Mark read' : 'تعليم كمقروء') + '</button>') +
      '</div>' +
    '</div>';
  }

  function buildCard() {
    var card = document.createElement('section');
    card.className = 'sls-card';
    card.id = 'adm-notif-card';
    card.innerHTML =
      '<div class="adm-usr-kpi-top">' +
        '<h2 class="sls-card-title">' + AW.esc(en() ? 'Notices from real events' : 'التنبيهات من الأحداث الفعلية') +
          '<span class="adm-live-badge" title="' + AW.esc(en() ? 'These notices are read from the notifications table.' : 'هذه التنبيهات مقروءة من جدول التنبيهات في قاعدة البيانات.') + '">' +
          AW.esc(en() ? 'Live data' : 'بيانات حقيقية') + '</span></h2>' +
        '<div style="display:flex;gap:0.4rem;">' +
          '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="adm-notif-toggle">' + AW.esc(en() ? 'Show / hide' : 'إظهار / إخفاء') + '</button>' +
          '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="adm-notif-readall">' + AW.esc(en() ? 'Mark all read' : 'تعليم الكل كمقروء') + '</button>' +
        '</div>' +
      '</div>' +
      '<p class="sls-card-desc" id="adm-notif-summary">…</p>' +
      '<div id="adm-notif-list" style="display:grid;gap:0.6rem;"></div>';
    return card;
  }

  function mount() {
    var host = document.querySelector('main') || document.body;
    var card = buildCard();
    host.insertBefore(card, host.firstChild);
    return card;
  }

  // Mount the feed inside a container a page owns, so the requests pages show
  // the same notices the control centre shows without moving their layout.
  function mountInto(el) {
    if (!el) return null;
    if (el.querySelector('#adm-notif-card')) return el.querySelector('#adm-notif-card');
    var card = buildCard();
    el.appendChild(card);
    wire(card);
    render(card);
    return card;
  }

  window.AdminNotifications = { mount: mountInto };

  function render(card) {
    return AW.apiFetch('/api/admin/notifications', { method: 'GET' }).then(function (res) {
      var items = (res && res.data) || [];
      var summary = (res && res.summary) || { total: items.length, unread: 0 };
      var summaryEl = card.querySelector('#adm-notif-summary');
      var listEl = card.querySelector('#adm-notif-list');
      var e = en();
      if (summaryEl) {
        summaryEl.textContent = items.length
          ? (e ? summary.unread + ' unread of ' + items.length : summary.unread + ' غير مقروء من ' + items.length)
          : (e ? 'No notices yet. They appear here when something happens.' : 'لا توجد تنبيهات بعد. تظهر هنا عند حدوث شيء فعلي.');
      }
      if (listEl) listEl.innerHTML = items.map(row).join('');
    }).catch(function () {
      var summaryEl = card.querySelector('#adm-notif-summary');
      if (summaryEl) summaryEl.textContent = en() ? 'Could not read the notices.' : 'تعذر قراءة التنبيهات.';
    });
  }

  function wire(card) {
    card.addEventListener('click', function (ev) {
      var readBtn = ev.target.closest('[data-notif-read]');
      if (readBtn) {
        readBtn.disabled = true;
        AW.apiFetch('/api/admin/notifications/' + encodeURIComponent(readBtn.getAttribute('data-notif-read')) + '/read', { method: 'POST' })
          .then(function () { return render(card); });
        return;
      }
      if (ev.target.id === 'adm-notif-readall') {
        AW.apiFetch('/api/admin/notifications/read-all', { method: 'POST' }).then(function () { return render(card); });
        return;
      }
      if (ev.target.id === 'adm-notif-toggle') {
        var list = card.querySelector('#adm-notif-list');
        if (list) list.style.display = list.style.display === 'none' ? 'grid' : 'none';
      }
    });
  }

  function start() {
    // The requests pages own their own container and mount this feed
    // themselves, so the automatic card would only duplicate it.
    if (document.getElementById('req-page-root')) return;
    var card = mount();
    wire(card);
    render(card);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
