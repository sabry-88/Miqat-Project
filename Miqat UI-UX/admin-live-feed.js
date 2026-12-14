/**
 * MIQAT - THE LIVE CARD BESIDE A PROTOTYPE ONE
 *
 * Four admin pages carry a prototype list whose table already exists in the
 * database: the money notices the admin portal received, the money slice of the
 * audit trail, the company agreement history and the weekly working hours. This
 * file draws one card from the real table on each of those pages, stamped
 * «بيانات حقيقية», and leaves the prototype card where it is with its own
 * «بيانات تجريبية» badge.
 *
 * The card reads its endpoint and its own words from the host element, and the
 * columns come from the response, so the same renderer draws all four. An empty
 * table is said in words, never drawn as a zero: a zero on a live card reads as
 * a measured value.
 */
(function () {
  'use strict';

  var HOST_ID = 'adm-live-feed';

  function token() {
    try { return localStorage.getItem('miqat_token') || sessionStorage.getItem('miqat_token') || ''; } catch (_) { return ''; }
  }
  function en() {
    try { return localStorage.getItem('miqat_lang') === 'en'; } catch (_) { return false; }
  }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function AW() { return window.AdminWorkspace || null; }

  function formatTime(iso) {
    var aw = AW();
    if (aw && typeof aw.formatDateTime === 'function' && iso) return aw.formatDateTime(iso);
    return iso || '—';
  }
  function formatNumber(v) {
    var aw = AW();
    if (aw && typeof aw.formatNumber === 'function' && v != null && v !== '') return aw.formatNumber(v);
    return v == null || v === '' ? '—' : String(v);
  }

  // One cell, by the kind the server declared. Times go through the shared
  // formatter so no raw ISO string ever reaches the page.
  function cell(row, col) {
    var v = row[col.key];
    if (col.kind === 'time') return esc(formatTime(v));
    if (col.kind === 'percent') {
      // Basis points: 500 bp is five percent, so the divisor is 100 and only once.
      if (v == null) return '—';
      return esc(formatNumber(Math.round(Number(v)) / 100) + '%');
    }
    if (col.kind === 'bool') return v ? (en() ? 'Yes' : 'نعم') : (en() ? 'No' : 'لا');
    if (col.kind === 'number') return esc(formatNumber(v));
    if (v == null || v === '') return '—';
    return esc(v);
  }

  function headingText(h) {
    return (h.getAttribute(en() ? 'data-live-feed-title-en' : 'data-live-feed-title') || h.getAttribute('data-live-feed-title') || '');
  }
  function descText(h) {
    return (h.getAttribute(en() ? 'data-live-feed-desc-en' : 'data-live-feed-desc') || h.getAttribute('data-live-feed-desc') || '');
  }

  function render(host, payload) {
    var readRoute = host.getAttribute('data-live-feed-read') || '';
    var title = headingText(host);
    var desc = descText(host);
    var cols = (payload && payload.columns) || [];
    var rows = (payload && payload.rows) || [];
    var source = (payload && payload.source) || '';
    var total = payload && typeof payload.total === 'number' ? payload.total : rows.length;
    // A row gets a button only when the server said this reader may mark it read,
    // so no control is ever drawn on a notice the route would refuse.
    var anyReadable = Boolean(readRoute) && rows.some(function (r) { return r && r.can_mark_read; });

    var body;
    if (!cols.length) {
      body = '<p class="sls-card-desc">' + (en() ? 'This card could not read its table.' : 'هذه البطاقة لم تستطع قراءة جدولها.') + '</p>';
    } else if (!rows.length) {
      body = '<p class="sls-card-desc">' + (en()
        ? 'Nothing is recorded in this table yet. Rows appear here the moment a real event writes one, and none of them is invented.'
        : 'لا يوجد صف مسجل في هذا الجدول بعد. الصفوف تظهر هنا أول ما يكتب حدث فعلي صفاً، ولا صف منها مكتوب بالنيابة.') + '</p>';
    } else {
      body = '<div style="overflow-x:auto;"><table class="sls-table"><thead><tr>' +
        cols.map(function (c) { return '<th>' + esc(en() ? (c.en || c.ar) : (c.ar || c.en)) + '</th>'; }).join('') +
        (anyReadable ? '<th>' + (en() ? 'Action' : 'إجراء') + '</th>' : '') +
        '</tr></thead><tbody>' +
        rows.map(function (row) {
          var act = '';
          if (anyReadable) {
            act = '<td>' + (row && row.can_mark_read
              ? '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-feed-read="' + esc(row.id) + '">' +
                (en() ? 'Mark read' : 'تحديده مقروءاً') + '</button>'
              : '') + '</td>';
          }
          return '<tr>' + cols.map(function (c) { return '<td>' + cell(row, c) + '</td>'; }).join('') + act + '</tr>';
        }).join('') +
        '</tbody></table></div>';
    }

    host.innerHTML =
      '<article class="sls-card">' +
        '<header class="sls-card-head"><h3 class="sls-card-title">' + esc(title) +
        (desc ? '<p class="sls-card-desc">' + esc(desc) + '</p>' : '') +
        body +
        (cols.length && rows.length
          ? '<p class="sls-card-desc" style="margin-top:0.5rem;">' +
              esc(en() ? 'Source: table ' : 'المصدر: جدول ') + esc(source) + ' — ' +
              esc(en() ? total + ' rows' : total + ' صف') + '</p>'
          : '') +
      '</article>';

    if (anyReadable) {
      [].slice.call(host.querySelectorAll('[data-feed-read]')).forEach(function (b) {
        b.addEventListener('click', function () {
          var id = b.getAttribute('data-feed-read');
          b.disabled = true;
          markRead(readRoute, id).then(function () { load(host); }).catch(function (err) {
            b.disabled = false;
            var aw = AW();
            var msg = (err && err.message) || '';
            if (aw && typeof aw.showToast === 'function') {
              aw.showToast((en() ? 'Not marked read: ' : 'لم تُسجَّل القراءة: ') + (msg || '—'));
            }
          });
        });
      });
    }
  }

  // One press, one row, one route: the notice the reader owns is marked read on
  // the server, and the card is redrawn from the table rather than patched here.
  function markRead(template, id) {
    var url = template.replace('{id}', encodeURIComponent(String(id == null ? '' : id)));
    var headers = { 'content-type': 'application/json' };
    var t = token();
    if (t) headers.authorization = 'Bearer ' + t;
    return fetch(url, { method: 'POST', headers: headers, credentials: 'include', body: '{}' })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (body) {
          if (!r.ok) throw new Error((body && (body.error || body.message)) || ('HTTP ' + r.status));
          return body;
        });
      });
  }

  function load(host) {
    var url = host.getAttribute('data-live-feed');
    if (!url) return;
    var headers = { 'content-type': 'application/json' };
    var t = token();
    if (t) headers.authorization = 'Bearer ' + t;
    return fetch(url, { headers: headers, credentials: 'include' })
      .then(function (r) { return r.json(); })
      .then(function (res) { render(host, res || {}); })
      .catch(function () {
        host.innerHTML = '<article class="sls-card"><p class="sls-card-desc">' +
          (en() ? 'The table could not be read just now.' : 'تعذر قراءة الجدول الآن.') + '</p></article>';
      });
  }

  function start() {
    // A page can carry more than one live card: the profits governance page
    // shows the money audit trail and the approval log side by side.
    var hosts = document.querySelectorAll('[data-live-feed]');
    if (!hosts.length) return;
    var list = [].slice.call(hosts);
    list.forEach(function (host) { load(host); });
    var aw = AW();
    if (aw && typeof aw.onRefresh === 'function') {
      aw.onRefresh(function () { list.forEach(function (host) { load(host); }); });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
