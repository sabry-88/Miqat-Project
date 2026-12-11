/**
 * MIQAT — ACCOUNTS CANCELLATIONS REGISTER, LIVE
 *
 *   GET /api/accounts/portal/cancellations  -> the register rows, the cards and
 *                                              the tab counts, from the database
 *
 * Every cancellation request is a booking_cancellations row; the refund state on
 * each row is derived from the refunds table:
 *   بانتظار التحويل        approved, nothing sent
 *   قيد المعالجة البنكية   transferred_at recorded, receipt not confirmed
 *   مكتمل ومؤكد بنكياً     customer_confirmed_at (or the refund is paid)
 *   متعثر                  failed_at set: the bank refused the wire
 *   لا يوجد استرداد        no refund on the booking, or the refund was rejected
 *
 * The request source is who asked: the customer's own account, or the company
 * side. When no requester is recorded the row says «غير مسجّل» instead of
 * guessing a side.
 */
(function () {
  'use strict';

  var MOCK = window.AccountsMockData;
  if (!MOCK) return;

  function authToken() {
    try { return localStorage.getItem('miqat_token'); } catch (e) { return null; }
  }

  function get(path) {
    var xhr = new XMLHttpRequest();
    try { xhr.open('GET', path, false); } catch (e) { return null; }
    xhr.setRequestHeader('Accept', 'application/json');
    var token = authToken();
    if (token) xhr.setRequestHeader('Authorization', 'Bearer ' + token);
    try { xhr.send(null); } catch (e) { return null; }
    if (!(xhr.status >= 200 && xhr.status < 300)) return null;
    var json = null;
    try { json = JSON.parse(xhr.responseText); } catch (e) { return null; }
    return json ? json.data : null;
  }

  var cache = {};

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', paintNote); else paintNote();

  function query(filters) {
    var f = filters || {};
    var parts = [];
    function add(k, v) { if (v !== undefined && v !== null && v !== '' && v !== 'all' && v !== false) parts.push(k + '=' + encodeURIComponent(v)); }
    add('section', f.section);
    add('q', f.query);
    add('source', f.source);
    add('cancellation_status', f.cancellation_status);
    add('refund_status', f.refund_status);
    add('from', f.dateFrom);
    add('to', f.dateTo);
    if (f.hasPendingPayments === true) parts.push('has_pending=1');
    return parts.join('&');
  }

  function load(filters) {
    var qs = query(filters);
    if (!(qs in cache)) cache[qs] = get('/api/accounts/portal/cancellations' + (qs ? '?' + qs : ''));
    return cache[qs];
  }

  // The header pill said the whole page was illustrative. The register, its five
  // cards and the tab counts are read from the database now; the report centre
  // tab is still the prototype, and the page says so.
  function paintNote() {
    var l = (function () { try { return localStorage.getItem('miqat_lang') === 'en' ? 'en' : 'ar'; } catch (e) { return 'ar'; } })();
    var pill = document.querySelector('.acc-demo-pill span[data-i18n="accounts_workspace.demo_badge"]') ||
      document.querySelector('span[data-i18n="accounts_workspace.demo_badge"]');
    if (pill) {
      pill.removeAttribute('data-i18n');
      pill.textContent = l === 'ar' ? 'بيانات مباشرة من قاعدة البيانات' : 'Live data from the database';
    }
    var tabs = document.getElementById('can-tab-reports');
    if (tabs && !tabs.querySelector('.acc-live-badge')) {
      var b = document.createElement('span');
      b.className = 'acc-live-badge';
      b.style.cssText = 'margin-inline-start:6px;font-size:10px;font-weight:700;padding:1px 6px;border-radius:999px;border:1px dashed currentColor;opacity:.8;';
      b.textContent = l === 'ar' ? 'تجريبي' : 'prototype';
      tabs.appendChild(b);
    }
    var host = document.querySelector('.acc-page-body') || document.querySelector('main') || document.body;
    if (!host || host.querySelector('.acc-cancellation-note')) return;
    var note = document.createElement('div');
    note.className = 'acc-calc-note acc-cancellation-note';
    note.setAttribute('role', 'note');
    note.style.cssText = 'margin-bottom:16px;display:flex;gap:10px;align-items:flex-start;';
    var badge = document.createElement('span');
    badge.className = 'adm-demo-badge';
    badge.style.cssText = 'display:inline-block;font-size:10px;font-weight:700;padding:1px 7px;border-radius:999px;border:1px dashed #b45309;color:#b45309;background:rgba(180,83,9,.06);flex-shrink:0;margin-top:2px;';
    badge.textContent = l === 'ar' ? 'تجريبي' : 'prototype';
    var text = document.createElement('span');
    text.textContent = l === 'ar'
      ? 'طلبات الإلغاء والكروت وعدادات التبويبات بتتقرأ من قاعدة البيانات. تبويب «مركز التقارير والجدولة الآلية» لسه تجريبي. مصدر الطلب بيظهر «غير مسجّل» لو مفيش مستخدم مسجّل كصاحب الطلب.'
      : 'Cancellation requests, the cards and the tab counts are read from the database. The report centre tab is still prototype. The request source reads "not recorded" when no requesting user is stored.';
    note.appendChild(badge);
    note.appendChild(text);
    var registerView = document.getElementById('can-register-view');
    if (registerView && registerView.parentNode) registerView.parentNode.insertBefore(note, registerView);
    else host.insertBefore(note, host.firstElementChild || null);
  }

  MOCK.getCancellationSummary = function () {
    var d = load({});
    return (d && d.summary) || {
      totalRequests: 0, awaitingReview: 0, pendingRefunds: 0, completedRefunds: 0,
      failedOperations: 0, totalRefundDuePending: 0, totalRefundExecuted: 0, unrecordedSource: 0
    };
  };

  MOCK.getCancellationRequests = function (filters) {
    var d = load(filters || {});
    return (d && d.rows) || [];
  };

  // The report centre on this page used to list invented schedules and an
  // invented history. Both come from the report tables now: templates the desk
  // created, and the runs that really produced a file.
  MOCK.getScheduledReportTemplates = function () {
    var res = get('/api/accounts/portal/reports/templates');
    var list = res || [];
    var ar = { daily: 'يومي', weekly: 'أسبوعي', monthly: 'شهري' };
    var en = { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly' };
    return list.map(function (t) {
      return {
        id: t.id,
        name_ar: t.title_ar,
        name_en: t.title_en,
        frequency_ar: ar[t.frequency] || t.frequency,
        frequency_en: en[t.frequency] || t.frequency,
        description_ar: 'مستلمو التقرير: ' + (t.recipients || []).join(', '),
        description_en: 'Recipients: ' + (t.recipients || []).join(', '),
        status_ar: t.status === 'active' ? 'نشط' : 'موقوف',
        status_en: t.status === 'active' ? 'Active' : 'Paused',
        next_run: t.next_run_at || '—',
        recipients: t.recipients || [],
        format: String(t.format || '').toUpperCase(),
        status: t.status
      };
    });
  };

  MOCK.getReportHistory = function () {
    var res = get('/api/accounts/portal/reports/runs?kind=cancellations');
    var list = res || [];
    return list.map(function (r) {
      return {
        id: r.reference,
        title_ar: r.title_ar,
        title_en: r.title_en,
        generated_at: r.created_at,
        generated_by_ar: r.generated_by_name || '—',
        generated_by_en: r.generated_by_name || '—',
        records_count: r.row_count,
        file_size: r.size_bytes >= 1048576 ? (r.size_bytes / 1048576).toFixed(2) + ' MB'
          : (r.size_bytes >= 1024 ? (r.size_bytes / 1024).toFixed(1) + ' KB' : r.size_bytes + ' B'),
        filename: r.file || 'report.csv',
        download: r.file ? '/api/accounts/portal/reports/runs/' + encodeURIComponent(r.id) + '/download' : null
      };
    });
  };

  MOCK.getCancellationCounts = function () {
    var d = load({});
    return (d && d.counts) || { current: 0, archive: 0, all: 0 };
  };
})();
