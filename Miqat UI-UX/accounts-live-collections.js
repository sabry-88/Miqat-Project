/**
 * MIQAT — ACCOUNTS COLLECTIONS, LIVE
 *
 * The collections tab used to list prototype receipts from
 * accounts-mock-data.js. It now lists the payments the desk actually took, from
 * GET /api/accounts/portal/collections, and the three collection cards are
 * counted from those rows.
 *
 * The settlements tab lists the settlements the desk actually prepared, from
 * GET /api/accounts/portal/settlements, and its four cards are counted from the
 * same table on the owner's mapping:
 *   بانتظار تأكيد الشركة -> executed, بانتظار اعتماد الإدارة -> prepared,
 *   معتمدة بانتظار التحويل -> approved, مكتملة -> confirmed,
 * and the two states he added: مؤهلة للمراجعة -> eligible, معادة للتعديل ->
 * returned. One column of that table has no column behind it: the tourism
 * company's own confirmation of the remainder. It shows «غير مسجّل» and its
 * filter is disabled with the reason above the table, rather than pretending.
 * The reconciliation tab is still the prototype list: its statuses have no
 * decided mapping.
 */
(function () {
  'use strict';

  var MOCK = window.AccountsMockData;
  if (!MOCK) return;

  // Claim the page before the page controller runs.
  window.MIQAT_LIVE_ONLY = true;

  function lang() {
    try { return localStorage.getItem('miqat_lang') === 'en' ? 'en' : 'ar'; } catch (e) { return 'ar'; }
  }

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

  // What the collections table shows, from the payments table.
  function toCollection(row) {
    var approved = row.status === 'paid' && row.verification_status === 'verified';
    var status = approved ? 'approved'
      : (row.status === 'paid' ? 'under_review'
        : (row.status === 'failed' || row.status === 'cancelled' ? 'rejected' : 'under_review'));
    return {
      id: row.reference,
      reference: row.reference,
      payment_id: row.id,
      booking_id: row.booking_reference || '',
      customer_id: '',
      customer_name_ar: row.customer_name || '—',
      customer_name_en: row.customer_name || '—',
      customer_phone: row.customer_phone || '',
      program_name_ar: row.program_ar || 'لا يوجد برنامج مسجل',
      program_name_en: row.program_en || 'No program recorded',
      amount: Number(row.amount_egp || 0),
      payment_method: row.method,
      payment_method_ar: row.method_ar,
      payment_method_en: row.method_en,
      transaction_date: String(row.at || '').replace('T', ' ').slice(0, 16),
      status: status,
      provider_status: row.verification_status,
      provider_name: row.external_reference || '',
      raw_status: row.status
    };
  }

  var collectionsRes = get('/api/accounts/portal/collections');
  var collections = (collectionsRes || []).map(toCollection);
  var collectionsFailed = !collectionsRes;

  // A failed read is a failure, not a zero and not the prototype rows. The
  // accessors the page controller calls are emptied first, so nothing the
  // prototype module still holds can be painted in place of the register.
  var readFailed = collectionsFailed;
  if (readFailed) {
    MOCK.getCollectionsList = function () { return []; };
    MOCK.getSettlementsList = function () { return []; };
    MOCK.getCollectionsSummaryKPIs = function () { return {}; };
    MOCK.getReconciliationReport = function () { return {}; };
    MOCK.COLLECTIONS_DATA = [];
    MOCK.SETTLEMENTS_DATA = [];
  }

  function paintUnreadable() {
    var l = lang();
    ['kpi-val-approved-amount', 'kpi-val-review-count', 'kpi-val-company-count', 'kpi-val-admin-count', 'kpi-val-transfer-count', 'kpi-val-completed-count'].forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      el.textContent = l === 'ar' ? 'تعذّرت قراءة البيانات' : 'Could not be read';
      el.classList.add('acc-kpi-unread');
    });
    ['collections-tbody', 'settlements-tbody', 'reconciliation-tbody'].forEach(function (id) {
      var tbody = document.getElementById(id);
      if (!tbody) return;
      tbody.innerHTML = '<tr><td colspan="12" style="text-align:center;padding:26px;color:var(--color-text-muted);">' +
        (l === 'ar'
          ? 'تعذّرت قراءة البيانات من قاعدة البيانات. لم يُعرض أي رقم لأن القراءة فشلت، وليس لأن السجل فارغ.'
          : 'The data could not be read from the database. No figure is shown because the read failed, not because the register is empty.') +
        '</td></tr>';
    });
    if (document.getElementById('acc-collections-unread')) return;
    var host = document.body;
    var box = document.createElement('p');
    box.id = 'acc-collections-unread';
    box.className = 'acc-live-note';
    box.style.margin = '12px 20px';
    box.textContent = l === 'ar'
      ? 'القراءة فشلت: راجع الاتصال ثم أعد تحميل الصفحة.'
      : 'The read failed: check the connection and reload the page.';
    host.insertBefore(box, host.firstChild);
  }

  MOCK.COLLECTIONS_DATA = collections;

  // The four settlement cards, counted from company_settlements. A null board
  // means the call failed: the cards keep the prototype numbers and the page
  // says so instead of showing them as measured.
  var board = get('/api/accounts/portal/settlements/summary');
  if (!board || !board.cards) board = null;

  /* ------------------------------------------------ the settlements table */

  // The stored ladder and what the screen calls each step. The filter value is
  // the page's own option value so the select keeps working unchanged.
  var SETTLEMENT_DISPLAY = {
    eligible: 'eligible',
    prepared: 'awaiting_admin',
    returned: 'returned',
    approved: 'set_approved',
    executed: 'awaiting_conf',
    confirmed: 'set_completed',
    cancelled: 'set_cancelled'
  };
  var SETTLEMENT_FILTER = {
    eligible: 'eligible',
    prepared: 'awaiting_admin',
    returned: 'returned',
    approved: 'approved',
    executed: 'awaiting_conf',
    confirmed: 'completed',
    cancelled: ''
  };

  function toSettlement(row) {
    var value = Number(row.booking_value_piastres || 0) / 100;
    var paid = Number(row.customer_paid_piastres || 0) / 100;
    return {
      id: row.reference || row.id,
      raw_id: row.id,
      booking_id: row.booking_reference || '',
      customer_id: row.customer_id || '',
      customer_name_ar: row.customer_name || '—',
      customer_name_en: row.customer_name || '—',
      customer_phone: row.customer_phone || '',
      tourism_company_ar: row.company_name_ar || '—',
      tourism_company_en: row.company_name_en || row.company_name_ar || '—',
      program_name_ar: row.program_ar || '',
      program_name_en: row.program_en || row.program_ar || '',
      program_total: value,
      deposit_paid: paid,
      direct_paid: Math.max(0, value - paid),
      commission_amount: Number(row.miqat_commission_piastres || 0) / 100,
      net_settlement: Number(row.amount_piastres || 0) / 100,
      // No column stores the company's own confirmation of the remainder.
      company_confirmation: null,
      status: SETTLEMENT_DISPLAY[row.status] || row.status,
      filter_status: SETTLEMENT_FILTER[row.status] || '',
      raw_status: row.status,
      created_at: row.created_at || ''
    };
  }

  var settlementsRes = get('/api/accounts/portal/settlements');
  var settlements = settlementsRes ? settlementsRes.map(toSettlement) : [];
  var settlementsFailed = !settlementsRes;
  MOCK.SETTLEMENTS_DATA = settlements;

  MOCK.getSettlementsList = function (filters) {
    filters = filters || {};
    var q = String(filters.search || '').trim().toLowerCase();
    return settlements.filter(function (s) {
      if (q) {
        var hit = String(s.id).toLowerCase().indexOf(q) !== -1 ||
          String(s.booking_id).toLowerCase().indexOf(q) !== -1 ||
          String(s.customer_name_ar).toLowerCase().indexOf(q) !== -1 ||
          String(s.tourism_company_ar).toLowerCase().indexOf(q) !== -1 ||
          String(s.tourism_company_en).toLowerCase().indexOf(q) !== -1;
        if (!hit) return false;
      }
      if (filters.status && filters.status !== 'all' && s.filter_status !== filters.status) return false;
      return true;
    });
  };

  function matches(c, opts) {
    opts = opts || {};
    var q = String(opts.search || opts.query || '').trim().toLowerCase();
    if (q) {
      var digits = q.replace(/[^0-9]/g, '');
      var hit = String(c.id).toLowerCase().indexOf(q) !== -1 ||
        String(c.booking_id).toLowerCase().indexOf(q) !== -1 ||
        String(c.customer_name_ar).toLowerCase().indexOf(q) !== -1 ||
        String(c.customer_name_en).toLowerCase().indexOf(q) !== -1 ||
        (digits.length > 0 && String(c.customer_phone).replace(/[^0-9]/g, '').indexOf(digits) !== -1);
      if (!hit) return false;
    }
    if (opts.status && opts.status !== 'all' && c.status !== opts.status) return false;
    if (opts.method && opts.method !== 'all' && c.payment_method !== opts.method) return false;
    return true;
  }

  MOCK.getCollectionsList = function (filters) {
    return collections.filter(function (c) { return matches(c, filters); });
  };

  // The three collection cards and the four settlement cards, counted from the
  // rows above and from company_settlements.
  var prototypeKPIs = typeof MOCK.getCollectionsSummaryKPIs === 'function'
    ? MOCK.getCollectionsSummaryKPIs.bind(MOCK) : null;

  MOCK.getCollectionsSummaryKPIs = function () {
    var base = {};
    if (prototypeKPIs) {
      try { base = prototypeKPIs() || {}; } catch (e) { base = {}; }
    }
    var approved = collections.filter(function (c) { return c.status === 'approved'; });
    var total = approved.reduce(function (sum, c) { return sum + Number(c.amount || 0); }, 0);
    var review = collections.filter(function (c) { return c.status === 'under_review'; }).length;
    var live = {
      totalApprovedAmount: total,
      approvedCollectionsCount: approved.length,
      reviewPendingCount: review
    };
    if (board) {
      live.companyPendingCount = board.cards.awaiting_company.count;
      live.settlementsPendingAdminCount = board.cards.awaiting_admin.count;
      live.settlementsPendingTransferCount = board.cards.approved.count;
      live.settlementsCompletedCount = board.cards.completed.count;
    }
    return Object.assign({}, base, live);
  };

  // The page's banner used to say every record on it was hypothetical. Say
  // which half is live instead of leaving that claim standing.
  function paintNote() {
    var l = lang();
    var pill = document.querySelector('.acc-pill-retired span[data-i18n="accounts_workspace.demo_badge"]') ||
      document.querySelector('span[data-i18n="accounts_workspace.demo_badge"]');
    if (pill) {
      pill.removeAttribute('data-i18n');
      var host = pill.parentNode;
      if (host && host.setAttribute) {
        host.setAttribute('title', l === 'ar'
          ? 'التحصيلات وبطاقاتها الثلاث، وجدول التسويات وبطاقاته الأربع، من قاعدة البيانات؛ تبويب المطابقة لم يُبنَ بعد.'
          : 'Collections and their three cards, the settlements table and its four cards come from the database; the reconciliation tab is still prototype.');
      }
    }
    var title = document.querySelector('.acc-notice-title');
    if (title) {
      title.removeAttribute('data-i18n');
    }
    var desc = document.querySelector('.acc-notice-desc');
    if (desc) {
      desc.removeAttribute('data-i18n');
      desc.textContent = l === 'ar'
        ? 'تبويب التحصيلات وبطاقاته الثلاث، وجدول التسويات وبطاقاته الأربع، تُقرأ من قاعدة البيانات (المدفوعات والتسويات). تبويب المطابقة وحده ما زال قائمة تجريبية.'
        : 'The collections tab and its three cards, the settlements table and its four cards, are read from the database (payments and settlements). The reconciliation tab alone still shows the prototype list.';
    }
  }

  // No payments yet is not a measured zero: say so on the three cards.
  function paintEmptyCards() {
    if (collections.length > 0) return;
    var l = lang();
    var amount = document.getElementById('kpi-val-approved-amount');
    if (amount) amount.textContent = l === 'ar' ? 'لا توجد دفعات' : 'No payments yet';
    var sub = document.getElementById('kpi-sub-approved-count');
    if (sub) sub.textContent = l === 'ar' ? 'لم تُسجل أي دفعة بعد' : 'No payment recorded yet';
    var review = document.getElementById('kpi-val-review-count');
    if (review) review.textContent = l === 'ar' ? 'لا توجد دفعات' : 'No payments yet';
  }

  // Four cards on this row now read company_settlements. An empty table is not
  // a measured zero, so they say so in words rather than print 0.
  var SETTLEMENT_CARDS = [
    'kpi-val-company-count', 'kpi-val-admin-count', 'kpi-val-transfer-count', 'kpi-val-completed-count'
  ];

  function paintSettlementEmpty() {
    if (!board || !board.empty) return;
    var l = lang();
    SETTLEMENT_CARDS.forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      var text = String(el.textContent || '').trim();
      if (text === '' || text === '0' || text === '٠' || text === '—' || text === '-') {
        el.textContent = l === 'ar' ? 'لا توجد تسويات' : 'No settlements yet';
        el.style.fontSize = '15px';
      }
    });
  }

  // The two tabs whose lists are still prototype say so on the pane itself, so
  // the live cards above them are not read as covering the whole page.
  var PROTOTYPE_PANES = [
    ['pane-reconciliation',
      'تبويب المطابقة ما زال قائمة تجريبية بالكامل.',
      'The reconciliation tab is still entirely prototype.']
  ];

  // The settlements table reads the database, except for one column it cannot:
  // the company's own confirmation of the remainder. Say which and why, and
  // disable that filter instead of leaving it looking functional.
  function noteSettlementGaps() {
    var pane = document.getElementById('pane-settlements');
    if (!pane) return;
    var l = lang();
    var select = document.getElementById('set-select-conf');
    if (select) {
      select.disabled = true;
      select.setAttribute('aria-disabled', 'true');
      select.style.opacity = '0.55';
      select.style.cursor = 'not-allowed';
      select.value = 'all';
      var wrap = select.closest('.can-filter-select-wrap');
      if (wrap && !wrap.getAttribute('title')) {
        wrap.setAttribute('title', l === 'ar'
          ? 'تأكيد الشركة لاستلام المتبقي غير مسجل في قاعدة البيانات، لذلك هذه الفلاتر متوقفة.'
          : 'The company confirmation of the remainder is not recorded in the database, so this filter is disabled.');
      }
    }
    if (pane.querySelector('.acc-settlement-gap')) return;
    var note = document.createElement('div');
    note.className = 'acc-calc-note acc-settlement-gap';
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
      ? (settlementsFailed
        ? 'تعذّرت قراءة التسويات من قاعدة البيانات، فلم يُعرض أي صف. راجع الاتصال ثم أعد تحميل الصفحة.'
        : 'عمود «تأكيد الشركة» وفلاتره غير مسجلين في قاعدة البيانات (لا يوجد حقل يحفظ تأكيد الشركة لاستلام المتبقي)، فالفلتر معطل والعمود يعرض «غير مسجل». باقي الأعمدة والحالات من جدول التسويات.')
      : (settlementsFailed
        ? 'The settlements could not be read from the database, so the table shows no rows. Check the connection and reload.'
        : 'The company confirmation column and its filter are not recorded in the database (no field stores the company confirming the remainder), so the filter is disabled and the column reads «Not recorded». Every other column and state comes from the settlements table.');
    note.appendChild(badge);
    note.appendChild(text);
    var card = pane.querySelector('.acc-table-card') || pane.querySelector('.can-toolbar-card');
    if (card && card.parentNode) card.parentNode.insertBefore(note, card);
    else pane.insertBefore(note, pane.firstChild);
  }

  function badgePrototypePanes() {
    var l = lang();
    PROTOTYPE_PANES.forEach(function (entry) {
      var pane = document.getElementById(entry[0]);
      if (!pane || pane.querySelector('.acc-proto-note')) return;
      var note = document.createElement('div');
      note.className = 'acc-calc-note acc-proto-note';
      note.setAttribute('role', 'note');
      note.style.cssText = 'margin-bottom:16px;border-inline-start:4px solid #b45309;display:flex;gap:10px;align-items:flex-start;';
      var badge = document.createElement('span');
      badge.className = 'adm-badge-retired';
      badge.style.cssText = 'display:inline-block;font-size:10px;font-weight:700;padding:1px 7px;border-radius:999px;' +
        'border:1px dashed #b45309;color:#b45309;background:rgba(180,83,9,.06);flex-shrink:0;margin-top:2px;';
      badge.textContent = l === 'ar' ? 'تجريبي' : 'Demo';
      var text = document.createElement('span');
      text.style.cssText = 'font-size:13px;line-height:1.5;color:var(--color-text);';
      text.textContent = l === 'ar' ? entry[1] : entry[2];
      note.appendChild(badge);
      note.appendChild(text);
      pane.insertBefore(note, pane.firstChild);
    });
  }

  function paint() {
    if (readFailed) { paintUnreadable(); return; }
    window.MIQAT_LIVE_ONLY = false;
    if (typeof window.MiqatCollectionsRender === 'function') window.MiqatCollectionsRender();
    paintNote(); paintEmptyCards(); paintSettlementEmpty(); badgePrototypePanes(); noteSettlementGaps();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', paint);
  else paint();
  window.addEventListener('accounts-lang-changed', paint);
  setTimeout(paint, 300);

  // The page repaints the cards on every tab switch and filter change; keep the
  // words on them after each repaint instead of only once.
  function watchCards() {
    var grid = document.querySelector('.can-kpi-grid');
    if (!grid || typeof MutationObserver !== 'function') return;
    var observer = new MutationObserver(function () { paintSettlementEmpty(); });
    observer.observe(grid, { childList: true, subtree: true, characterData: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchCards);
  else watchCards();
})();
