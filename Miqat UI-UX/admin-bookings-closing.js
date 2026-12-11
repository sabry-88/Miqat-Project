/**
 * MIQAT - CLOSING A BOOKING
 *
 * The owner's rule: when all the money owed on a booking has been received and
 * the contract file is back signed, the platform tells the administrator the
 * booking is finished and paid in full, and the administrator is the one who
 * moves it to completed. This card is where that happens.
 *
 * Every number on it comes from /api/admin/bookings/closing, which reads the
 * payments, the payment schedule and the contract. Nothing is written by this
 * page except the one decision the administrator is allowed to make, and that
 * decision goes through the server's own check, not through the page.
 */
(function () {
  'use strict';

  var CARD_ID = 'adm-bookings-closing';

  function token() {
    try { return localStorage.getItem('miqat_token') || sessionStorage.getItem('miqat_token') || ''; } catch (_) { return ''; }
  }
  function en() {
    var AW = window.AdminWorkspace;
    return AW && typeof AW.isEn === 'function' ? AW.isEn() : false;
  }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function egp(piastres) {
    var n = Number(piastres) || 0;
    return (n / 100).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  }
  function when(iso) {
    if (!iso) return '—';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso).slice(0, 16).replace('T', ' ');
    return d.toLocaleString(en() ? 'en-GB' : 'ar-EG', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  function reason(code, state) {
    var ar = {
      BOOKING_NOT_FULLY_PAID: 'الحجز لسه مش مدفوع بالكامل. المتبقي ' + egp(state && state.remaining_piastres) + ' ج.م.',
      CONTRACT_NOT_SIGNED: 'ملف التعاقد لسه مرجعش ممضي.',
      BOOKING_ALREADY_COMPLETED: 'الحجز مقفول بالفعل.',
      BOOKING_NOT_FOUND: 'الحجز مش موجود.'
    };
    var eng = {
      BOOKING_NOT_FULLY_PAID: 'The booking is not paid in full. Remaining: ' + egp(state && state.remaining_piastres) + ' EGP.',
      CONTRACT_NOT_SIGNED: 'The signed contract has not come back yet.',
      BOOKING_ALREADY_COMPLETED: 'This booking is already closed.',
      BOOKING_NOT_FOUND: 'No such booking.'
    };
    return (en() ? eng : ar)[code] || (en() ? 'The booking could not be closed.' : 'مقدرناش نقفل الحجز.');
  }

  function api(path, options) {
    var headers = { 'content-type': 'application/json' };
    var t = token();
    if (t) headers.authorization = 'Bearer ' + t;
    return fetch(path, Object.assign({ headers: headers, credentials: 'include' }, options || {}))
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, status: r.status, body: j }; }); });
  }

  function chip(label, value, tone) {
    return '<span class="status-pill status-pill-' + tone + '">' + esc(label) + ' ' + esc(value) + '</span>';
  }

  function render(data, host, message) {
    if (!host) return;
    var ready = (data && data.ready) || [];
    var completed = (data && data.completed) || [];
    var e = en();

    var rows = ready.map(function (b) {
      return '<tr data-booking="' + esc(b.id) + '">' +
        '<td><strong>' + esc(b.reference) + '</strong></td>' +
        '<td>' + esc(b.customer_name || '—') + '</td>' +
        '<td>' + egp(b.paid_piastres) + ' ' + esc(b.currency || 'EGP') + '</td>' +
        '<td>' + esc(b.contract_number || '—') + '</td>' +
        '<td>' + (b.needs_verification
          ? '<span class="status-pill status-pill-amber">' + (e ? 'received, not verified yet' : 'مستلم وغير مُتحقق منه') + '</span>'
          : '<span class="status-pill status-pill-green">' + (e ? 'verified' : 'مُتحقق منه') + '</span>') + '</td>' +
        '<td><button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-close-booking="' + esc(b.id) + '">' +
          (e ? 'Close the booking' : 'إقفال الحجز') + '</button></td>' +
        '</tr>';
    }).join('');

    var doneRows = completed.slice(0, 6).map(function (b) {
      return '<tr><td>' + esc(b.reference) + '</td><td>' + esc(b.customer_name || '—') + '</td>' +
        '<td>' + egp(b.paid_piastres) + ' ' + esc(b.currency || 'EGP') + '</td>' +
        '<td>' + esc(when(b.completed_at)) + '</td></tr>';
    }).join('');

    host.innerHTML =
      '<section class="sls-card">' +
        '<header class="sls-card-head"><h3 class="sls-card-title">' +
          (e ? 'Closing bookings' : 'إقفال الحجوزات') +
          ' <span class="adm-live-badge" title="' + (e ? 'Read from the database.' : 'مقروء من قاعدة البيانات.') + '">' +
          (e ? 'Live data' : 'بيانات حقيقية') + '</span></h3></header>' +
        '<p class="sls-card-desc">' + (e
          ? 'A booking becomes closable when all the money owed on it has been received and its contract has come back signed. Closing it is the administrator\'s decision, and it is recorded in the audit trail.'
          : 'الحجز يبقى جاهز للإقفال لما الفلوس كلها تتحصل وملف التعاقد يرجع ممضي. القرار قرارك انت، وبيتسجل في سجل التدقيق.') + '</p>' +
        '<div style="display:flex;gap:0.4rem;flex-wrap:wrap;margin-bottom:0.6rem;">' +
          chip(e ? 'ready to close' : 'جاهزة للإقفال', (data && data.ready_count) || 0, 'amber') +
          chip(e ? 'closed' : 'مقفولة', (data && data.completed_count) || 0, 'green') +
          chip(e ? 'still waiting' : 'لسه مستنية', (data && data.waiting_count) || 0, 'slate') +
        '</div>' +
        (message ? '<p class="sls-card-desc" style="font-weight:700;">' + esc(message) + '</p>' : '') +
        (rows
          ? '<div style="overflow-x:auto;"><table class="sls-table"><thead><tr>' +
            '<th>' + (e ? 'Booking' : 'الحجز') + '</th><th>' + (e ? 'Customer' : 'العميل') + '</th>' +
            '<th>' + (e ? 'Paid' : 'المدفوع') + '</th>' +
            '<th>' + (e ? 'Contract' : 'العقد') + '</th><th>' + (e ? 'Money check' : 'حالة التحقق') + '</th><th></th>' +
            '</tr></thead><tbody>' + rows + '</tbody></table></div>'
          : '<p class="sls-card-desc">' + (e ? 'No booking is ready to close right now.' : 'مفيش حجز جاهز للإقفال دلوقتي.') + '</p>') +
        (doneRows
          ? '<h4 class="sls-card-title" style="margin-top:0.9rem;font-size:0.95rem;">' + (e ? 'Recently closed' : 'آخر الحجوزات المقفولة') + '</h4>' +
            '<div style="overflow-x:auto;"><table class="sls-table"><thead><tr>' +
            '<th>' + (e ? 'Booking' : 'الحجز') + '</th><th>' + (e ? 'Customer' : 'العميل') + '</th>' +
            '<th>' + (e ? 'Paid' : 'المدفوع') + '</th><th>' + (e ? 'Closed at' : 'وقت الإقفال') + '</th>' +
            '</tr></thead><tbody>' + doneRows + '</tbody></table></div>'
          : '') +
      '</section>';

    host.querySelectorAll('[data-close-booking]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-close-booking');
        btn.disabled = true;
        btn.textContent = e ? 'Closing…' : 'بيتقفل…';
        api('/api/admin/bookings/' + encodeURIComponent(id) + '/complete', { method: 'POST', body: JSON.stringify({}) })
          .then(function (res) {
            if (res.ok) {
              readNotice(id);
              load(e ? 'Booking closed.' : 'الحجز اتقفل.');
              return;
            }
            btn.disabled = false;
            btn.textContent = e ? 'Close the booking' : 'إقفال الحجز';
            render(data, host, reason((res.body && res.body.error) || '', res.body));
          })
          .catch(function () {
            btn.disabled = false;
            btn.textContent = e ? 'Close the booking' : 'إقفال الحجز';
            render(data, host, e ? 'The booking could not be closed.' : 'مقدرناش نقفل الحجز.');
          });
      });
    });
  }

  // The notice said this booking was ready. Once it is closed, that notice is
  // done, so it is marked read instead of sitting in the feed as an open action.
  function readNotice(bookingId) {
    api('/api/admin/notifications', { method: 'GET' }).then(function (res) {
      var rows = (res.body && res.body.data) || [];
      var notice = rows.filter(function (n) {
        return n.category === 'booking_ready_to_close' && n.entity_id === bookingId && !n.is_read;
      })[0];
      if (notice) {
        api('/api/admin/notifications/' + encodeURIComponent(notice.id) + '/read', { method: 'POST' })
          .then(refreshNoticeCard).catch(function () {});
      }
    }).catch(function () {});
  }

  // The feed is its own module, so it is rebuilt from its own source rather than
  // left showing an unread notice for a booking that is already closed.
  function refreshNoticeCard() {
    var card = document.getElementById('adm-notif-card');
    if (!card || !card.parentNode) return;
    if (!window.AdminNotifications || typeof window.AdminNotifications.mount !== 'function') return;
    var host = card.parentNode;
    var next = card.nextSibling;
    card.remove();
    var fresh = window.AdminNotifications.mount(host);
    // The feed rebuilds by appending, so put it back where it was instead of
    // letting it drop to the bottom of the page.
    if (fresh) {
      if (next && next.parentNode === host) host.insertBefore(fresh, next);
      else if (host.firstChild !== fresh) host.insertBefore(fresh, host.firstChild);
    }
  }

  function load(message) {
    var host = document.getElementById(CARD_ID);
    if (!host) return;
    api('/api/admin/bookings/closing', { method: 'GET' })
      .then(function (res) {
        if (!res.ok) {
          host.innerHTML = '<section class="sls-card"><p class="sls-card-desc">' +
            (en() ? 'The closing list could not be read.' : 'تعذر قراءة قائمة الإقفال.') + '</p></section>';
          return;
        }
        render(res.body && res.body.data, host, message);
      })
      .catch(function () {
        host.innerHTML = '<section class="sls-card"><p class="sls-card-desc">' +
          (en() ? 'The closing list could not be read.' : 'تعذر قراءة قائمة الإقفال.') + '</p></section>';
      });
  }

  function mount() {
    if (document.getElementById(CARD_ID)) return;
    var main = document.querySelector('main') || document.querySelector('.acc-main-content');
    if (!main) return;
    var box = document.createElement('div');
    box.id = CARD_ID;
    // Under the page's own command header, so the greeting card stays first and
    // this sits with the working cards rather than above them.
    var header = document.getElementById('adm-command-header');
    var notif = document.getElementById('adm-notif-card');
    if (header && header.parentNode) header.parentNode.insertBefore(box, header.nextSibling);
    else if (notif && notif.parentNode) notif.parentNode.insertBefore(box, notif.nextSibling);
    else main.insertBefore(box, main.firstChild);
    load();
    var AW = window.AdminWorkspace;
    if (AW && typeof AW.onRefresh === 'function') AW.onRefresh(function () { load(); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
